"""Run local browser tests with a fresh libSQL fixture."""
import os, sys, subprocess, time, urllib.request, tempfile, sqlite3, re, json
from pathlib import Path
base = 'http://127.0.0.1:4396'
db = '.tmp-e2e.db'
if any(Path('.').glob(db+'*')): raise RuntimeError('Fixture path occupied')
logs = Path(tempfile.gettempdir()) / 'irz42'
logs.mkdir(exist_ok=True)
env = dict(os.environ, TURSO_DATABASE_URL='file:'+db, USE_REMOTE_TURSO='0',
           AUTH_DEV_OTP_PREVIEW='1', ADMIN_OWNER_PASSWORD='E2E_Owner_Pass_2026!',
           ADMIN_PARTNER_PASSWORD='E2E_Partner_Pass_2026!', STORAGE_DRIVER='local', BASE_URL=base)
for key in 'TURSO_AUTH_TOKEN GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET RESEND_API_KEY AUTH_EMAIL_WEBHOOK_URL WHATSAPP_CLOUD_TOKEN WHATSAPP_OTP_WEBHOOK_URL SMS_OTP_WEBHOOK_URL BLOB_READ_WRITE_TOKEN AVATAR_BLOB_READ_WRITE_TOKEN'.split():
    env[key] = ''
if 'account-google.py' in sys.argv[1:]:
    env.update(GOOGLE_CLIENT_ID='local-sandbox.apps.example.test', GOOGLE_CLIENT_SECRET='local-fixture')
def run(cmd,name):
    with (logs/(name+'.log')).open('w') as out:
        rc = subprocess.run(cmd,env=env,stdout=out,stderr=subprocess.STDOUT,timeout=600).returncode
    print(name,rc,flush=True)
    (logs/(name+'.exit')).write_text(str(rc))
    return rc
import socket
with socket.socket() as sock:
    sock.bind(('127.0.0.1',4396))
original = set(Path('public/media/u/reviews').glob('*.webp'))
server = None
failed = False
try:
    if run(['node','scripts/seed-db.mjs'],'seed'): raise RuntimeError('seed')
    with (logs/'astro.log').open('w') as out:
        server = subprocess.Popen(['node','--require','./scripts/exfat-readlink-shim.cjs','./node_modules/astro/bin/astro.mjs','dev','--host','127.0.0.1','--port','4396','--ignore-lock'],env=env,stdout=out,stderr=subprocess.STDOUT)
        for _ in range(80):
            if server.poll() is not None: raise RuntimeError('server exited')
            try:
                with urllib.request.urlopen(base+'/account',timeout=15): break
            except OSError: time.sleep(1)
        else: raise RuntimeError('server failed to start')
        from concurrent.futures import ThreadPoolExecutor
        names = sys.argv[1:] or ['account-journeys.py','live-audit.py','v2-upgrade.py','smoke.mjs','account-v4.py','account-accessibility.py','account-output.py','account-wcag.py']
        def execute(name):
            return run(['node' if name.endswith('.mjs') else sys.executable,'e2e/'+name,base],name)
        if 'v2-upgrade.py' in names:
            names.remove('v2-upgrade.py')
            failed = bool(execute('v2-upgrade.py'))
        with ThreadPoolExecutor(max_workers=2) as pool:
            failed |= any(list(pool.map(execute,names)))
finally:
    if server:
        server.terminate()
        server.wait()
    try:
        if Path(db).is_file():
            con = sqlite3.connect(db)
            try:
                if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reviews'").fetchone():
                    for row in con.execute("SELECT photo_key, photos_json FROM reviews"):
                        for key in [row[0], *json.loads(row[1] or '[]')]:
                            if key and re.fullmatch(r'u/reviews/[a-f0-9-]{36}-640\.webp',key):
                                path = Path('public/media') / key
                                if path not in original and path.resolve().parent == Path('public/media/u/reviews').absolute():
                                    path.unlink(missing_ok=True)
            finally: con.close()
    finally:
        for suffix in ('','-wal','-shm','-journal'): Path(db+suffix).unlink(missing_ok=True)
sys.exit(int(failed))
