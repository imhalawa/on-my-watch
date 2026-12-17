"""Running a command-line tool a provider depends on, and saying how to set it up when it is missing or signed out."""
import re
import subprocess

# What to do when a tool is missing or signed out: tool name -> {'install': ..., 'login': ...}. Providers add their own.
FIXES = {
    'gh': {'install': 'Install gh, the GitHub CLI: https://cli.github.com', 'login': 'Sign in to GitHub: gh auth login'},
}
SIGNED_OUT = re.compile(r'\b40[13]\b|unauthori[sz]ed|auth login|not logged in|expired', re.I)


class SetupNeeded(Exception):
    """A tool is missing (need 'install') or signed out (need 'login')."""

    def __init__(self, tool, need, detail=''):
        super().__init__(FIXES[tool][need])
        self.tool, self.need, self.detail = tool, need, detail  # detail: what the tool itself said, kept for History


def call(tool, args, timeout):
    try:
        done = subprocess.run([tool, *args], capture_output=True, text=True, timeout=timeout)
    except FileNotFoundError:
        raise SetupNeeded(tool, 'install') from None
    if done.returncode != 0 and SIGNED_OUT.search(done.stdout + done.stderr):
        raise SetupNeeded(tool, 'login', (done.stdout + done.stderr).strip()[-400:])
    return done
