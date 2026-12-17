"""The Datadog adapter: runs saved Datadog queries through pup, the Datadog CLI. Everything that knows Datadog lives here;
the rest of on-my-watch only asks a provider to measure a query and to link to it (see providers/__init__.py)."""
import json
import re
import time
import urllib.parse

from .tools import SetupNeeded, call

NAME = 'datadog'
TOOL = 'pup'  # the command a run needs on the PATH
FIXES = {'install': 'Install pup, the Datadog CLI, and put it on your PATH', 'login': 'Sign in to Datadog: pup auth login'}
REDUCERS = {
    'avg': lambda v: sum(v) / len(v),
    'sum': sum,
    'max': max,
    'min': min,
    'last': lambda v: v[-1],
}


def run(args):
    """Runs pup and returns its JSON, waiting out Datadog's rate limit up to three times."""
    for attempt in range(4):
        try:
            done = call(TOOL, ['--no-agent', *args], 120)
        except SetupNeeded as needed:
            if needed.need != 'login':
                raise
            # Parallel calls race to renew pup's hourly token; the ones that lose see 401 while it renews.
            time.sleep(2)
            done = call(TOOL, ['--no-agent', *args], 120)
        out = done.stdout + done.stderr
        if done.returncode != 0 and 'Too many requests' in out and attempt < 3:
            reset = re.search(r'reset: (\d+)', out)
            time.sleep(min(int(reset.group(1)) + 1, 30) if reset else 10)
            continue
        if done.returncode != 0:
            raise RuntimeError(out.strip()[-400:])
        return json.loads(done.stdout[done.stdout.index('{'):])
    raise RuntimeError('rate limited')



def window_args(window):
    """pup's --from/--to for the window ending now."""
    return ['--from', window, '--to', 'now']


def reduce(values, how='avg'):
    values = [v for v in values if v is not None]
    return REDUCERS[how](values) if values else 0


def count_of(attrs):
    return float((attrs.get('compute') or attrs.get('computes') or {}).get('c0') or 0)


def rows(response):
    data = response.get('data')
    return (data.get('buckets') if isinstance(data, dict) else data) or []


def aggregate(source, query, compute, span, group=None, limit=None):
    """pup's logs or traces aggregate for one query; grouped by a field when group is given."""
    command = ['logs', 'aggregate', '--storage', 'indexes'] if source == 'logs' else ['traces', 'aggregate']
    grouping = ['--group-by', group] if group else []
    # pup's traces aggregate takes no --limit.
    limited = ['--limit', str(limit)] if limit and source == 'logs' else []
    return [*command, '--query', query, '--compute', compute, *grouping, *limited, *span]


def measure(query, run_pup, window='1h'):
    """The query's value over the window: one number, the query run exactly as written."""
    span = window_args(window)
    if query['source'] == 'metrics':
        response = run_pup(['metrics', 'query', '--query', query['query'], *span])
        return reduce([p[1] for s in response.get('series') or [] for p in s.get('pointlist') or []], query.get('reduce', 'avg'))
    response = run_pup(aggregate(query['source'], query['query'], query.get('compute', 'count'), span))
    return sum(count_of(row.get('attributes', row)) for row in rows(response))


SLOT = '\x00service\x00'
ENV_SLOT = '\x00env\x00'
NAMED = re.compile(r'(?<!\S)service:([^\s()"]+)(?!\S)')
ENV = re.compile(r'(?<!\S)env:([^\s()"]+)(?!\S)')
TRACE_GROUPS = 10  # what pup's traces aggregate returned at most when tried
# Datadog's own limit: 10 log aggregate calls each 10 seconds.
AT_ONCE = 10


def shape(query):
    """Queries that differ only in the one `service:<name>` they name, and for logs the one `env:<name>`, can be counted
    in one call grouped by those fields: (key shared by them, this query's (service, env)). env is None when it
    stays in the query: traces group by one field only. None for a metric, or a query naming no single service."""
    if query['source'] == 'metrics':
        return None
    services = NAMED.findall(query['query'])
    if len(services) != 1:
        return None
    template = NAMED.sub(f'service:{SLOT}', query['query'])
    envs = ENV.findall(query['query']) if query['source'] == 'logs' else []
    env = envs[0] if len(envs) == 1 else None
    if env:
        template = ENV.sub(f'env:{ENV_SLOT}', template)
    return (query['source'], template, query.get('compute', 'count')), (services[0], env)


def measure_together(shared, members, run_pup, window):
    """A query many services (and envs) share, counted for all of them at once: {(service, env): number}. Datadog allows
    few aggregate calls a second (10 per 10s for logs, 5 a minute for traces), so one call per query soon waits on it."""
    source, template, compute = shared
    span = window_args(window)
    services = sorted({service for service, _ in members})
    envs = sorted({env for _, env in members if env})
    any_of = lambda names: '(' + ' OR '.join(f'"{name}"' for name in names) + ')'
    group = 'service,env' if envs else 'service'
    # Traces return at most TRACE_GROUPS groups a call; logs take a limit as large as needed.
    size = TRACE_GROUPS if source == 'traces' else len(services)
    values = {member: 0.0 for member in members}
    for start in range(0, len(services), size):
        batch = services[start:start + size]
        query = template.replace(SLOT, any_of(batch)).replace(ENV_SLOT, any_of(envs))
        for row in rows(run_pup(aggregate(source, query, compute, span, group, max(len(batch), len(envs), 10)))):
            attrs = row.get('attributes', row)
            by = attrs.get('by') or {}
            member = (by.get('service'), by.get('env') if envs else None)
            if member in values:
                values[member] += count_of(attrs)
    return values



def display(query, value):
    if query['source'] == 'traces' and '@duration' in query.get('compute', ''):
        return f'{value / 1e9:.2f}s'  # span durations are in nanoseconds
    return str(int(value)) if float(value).is_integer() else f'{value:.2f}'



def link(config, query, span_ms):
    """The query in Datadog, pinned to the window the run checked."""
    app = f"https://app.{config['site']}"
    pinned = f'&from_ts={span_ms[0]}&to_ts={span_ms[1]}&live=false'
    if query['source'] == 'metrics':
        # shortcut: opens the metric explorer on the query; check the parameter if Datadog changes it
        return f"{app}/metric/explorer?exp_query={urllib.parse.quote(query['query'])}{pinned}"
    path = 'logs' if query['source'] == 'logs' else 'apm/traces'
    return f"{app}/{path}?query={urllib.parse.quote(query['query'])}{pinned}"




def check(config):
    """Datadog needs the site its queries live on."""
    site = config.get('site')
    if site is None:
        return ['config.site: is missing (Datadog site, such as datadoghq.com or datadoghq.eu)']
    if not isinstance(site, str) or not re.fullmatch(r'[a-z0-9.-]+', site):
        return [f'config.site: Datadog site, such as datadoghq.com or datadoghq.eu. Got {site!r}']
    return []
