import argparse
from pathlib import Path
from db import migrate
from auth import issue_reset
p=argparse.ArgumentParser(description='Trusted local operator only; verify account ownership before issuing a token.')
p.add_argument('--db',required=True); p.add_argument('--email',required=True)
a=p.parse_args(); path=Path(a.db); migrate(path); print(issue_reset(path,a.email))
