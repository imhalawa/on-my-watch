"""Where the numbers come from. A provider turns a saved query into one number and a link; on-my-watch checks that number
against the query's alert line and knows nothing else about the tool behind it. To add one, write providers/<name>.py with:

    NAME, TOOL, FIXES            its name, the command it needs, and what to do when that is missing or signed out
    run(args)                    runs the tool once and returns its JSON
    check(config)                the lines where the config breaks what this provider needs; empty when it holds
    measure(query, run, window)  the query's value over the window: one number
    shape(query)                 (key, member) when the query can be counted together with others; else None
    measure_together(key, members, run, window)   {member: number} for all of them in one call
    display(query, value)        the value as the pane shows it
    link(config, query, span_ms) where to open the query, pinned to the window the run checked

then list it in PROVIDERS below and in config.schema.json's `provider` enum."""
from . import datadog, tools

PROVIDERS = {datadog.NAME: datadog}
DEFAULT = datadog.NAME  # configs written before providers existed name none


def for_config(config):
    """The provider a config names (Datadog when it names none), with its tool's setup advice registered."""
    provider = PROVIDERS.get(config.get('provider', DEFAULT), PROVIDERS[DEFAULT])  # an unknown name is the schema check's to report
    tools.FIXES[provider.TOOL] = provider.FIXES
    return provider
