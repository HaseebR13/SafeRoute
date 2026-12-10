"""Start an isolated API and Chromium profile for the browser acceptance run."""
import contextlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import uuid
import workflow

root=Path(tempfile.gettempdir()).resolve()
work=root/("saferoute-browser-"+uuid.uuid4().hex)
work.mkdir()
profile=work/"chrome"
profile.mkdir()
chrome=os.environ.get("SAFEROUTE_CHROME") or next((s for s in (
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    shutil.which("chromium"),shutil.which("google-chrome")) if s and Path(s).is_file()),None)
if not chrome: raise SystemExit("Set SAFEROUTE_CHROME to a Chromium executable.")
try:
    with workflow.server(str(work),"sqlite") as url:
        admin=workflow.Client(url)
        admin.login("admin")
        for name,role,resource in [("west","Hospital","H-02"),("driver","Driver","AMB-01")]:
            admin.request("/admin/users",dict(username=name,password=workflow.PASS,role=role,resourceId=resource))
        args=[chrome,"--headless=new","--disable-gpu","--disable-background-networking","--disable-crash-reporter",
              "--no-first-run","--no-default-browser-check","--user-data-dir="+str(profile),"--remote-debugging-port=0","about:blank"]
        args.extend(os.environ.get("SAFEROUTE_CHROME_TEST_ARGS","").split())
        with tempfile.TemporaryFile() as log:
            browser=subprocess.Popen(args,stdout=log,stderr=log)
            try:
                marker=profile/"DevToolsActivePort"
                for _ in range(120):
                    if marker.is_file():break
                    if browser.poll() is not None:break
                    time.sleep(.15)
                if not marker.is_file():
                    log.seek(0);raise RuntimeError("Chromium did not start: "+log.read().decode(errors="replace")[-1000:])
                port=marker.read_text().splitlines()[0]
                env=dict(os.environ,SAFEROUTE_TEST_URL=url,SAFEROUTE_TEST_PASSWORD=workflow.PASS,
                         SAFEROUTE_CDP="http://127.0.0.1:"+port, SAFEROUTE_CLOSE_TEST_BROWSER="1")
                subprocess.run(["node",str(workflow.ROOT/"tests"/"browser.cjs")],env=env,check=True)
            finally:
                try:
                    browser.wait(timeout=12)
                except subprocess.TimeoutExpired:
                    browser.kill()
                    browser.wait(timeout=12)
finally:
    if work.resolve().parent==root and work.name.startswith("saferoute-browser-"):
        for retry in range(18):
            try:shutil.rmtree(work);break
            except PermissionError:
                if retry==17:raise
                time.sleep(.25)
