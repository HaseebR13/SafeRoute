"""Run against isolated storage. Use --mysql to create a disposable MySQL test schema."""
import concurrent.futures
import contextlib
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT=Path(__file__).resolve().parents[1]
APP=ROOT/"backend"
DLL=APP/"bin"/"Release"/"net10.0"/"SafeRoute.Api.dll"
PASS="For-test-"+secrets.token_urlsafe(18)
checks=0


def check(condition,label):
    global checks
    if not condition: raise AssertionError(label)
    checks+=1
    print("PASS:",label,flush=True)


def action():
    return uuid.uuid4().hex


class Client:
    def __init__(self,url):
        self.url=url
        self.opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def request(self,path,data=None,status=200):
        headers={} if data is None else {"Content-Type":"application/json","X-SafeRoute-Request":"1"}
        request=urllib.request.Request(self.url+"/api"+path,data=None if data is None else json.dumps(data).encode(),headers=headers)
        try: response=self.opener.open(request,timeout=25)
        except urllib.error.HTTPError as error: response=error
        with response:
            code=response.code
            raw=response.read()
        result=json.loads(raw) if raw and raw.startswith((b"{",b"[")) else raw.decode()
        if status is None: return code,result
        if code!=status: raise AssertionError(f"{path}: expected {status}, got {code}: {str(result)[:450]}")
        return result

    def login(self,name,password=PASS): self.request("/auth/login",dict(username=name,password=password))


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1",0))
        return s.getsockname()[1]


@contextlib.contextmanager
def server(directory,provider,extra=None):
    url="http://127.0.0.1:"+str(port())
    env=dict(os.environ,SAFEROUTE_ADMIN_PASSWORD=PASS,SAFEROUTE_DATA_DIR=directory,SAFEROUTE_DB=provider,
             Logging__LogLevel__Default="Warning",SAFEROUTE_PYTHON=sys.executable)
    env.update(extra or {})
    with tempfile.TemporaryFile() as log:
        process=subprocess.Popen(["dotnet",str(DLL),"--urls",url],cwd=APP,env=env,stdout=log,stderr=log)
        try:
            raw=urllib.request.build_opener(urllib.request.ProxyHandler({}))
            for _ in range(160):
                if process.poll() is not None: raise RuntimeError("API exited")
                try:
                    with raw.open(url+"/health",timeout=.5) as response:
                        if response.status==200:break
                except (OSError,urllib.error.URLError): time.sleep(.15)
            else: raise RuntimeError("Startup timed out")
            yield url
        except BaseException:
            log.seek(0)
            print(log.read().decode(errors="replace")[-4000:])
            raise
        finally:
            process.terminate()
            process.wait(timeout=10)


@contextlib.contextmanager
def test_database(use_mysql):
    if not use_mysql:
        yield "sqlite",{}
        return
    import mysql.connector
    name="saferoute_test_"+uuid.uuid4().hex
    conn=mysql.connector.connect(host=os.getenv("SAFEROUTE_MYSQL_HOST","127.0.0.1"),port=int(os.getenv("SAFEROUTE_MYSQL_PORT","3306")),
        user=os.environ["SAFEROUTE_MYSQL_USER"],password=os.environ["SAFEROUTE_MYSQL_PASSWORD"],autocommit=True,connection_timeout=6)
    cursor=conn.cursor()
    cursor.execute("CREATE DATABASE "+name+" CHARACTER SET utf8mb4")
    try: yield "mysql",{"SAFEROUTE_MYSQL_DATABASE":name}
    finally:
        cursor.execute("DROP DATABASE "+name)
        conn.close()


def chat_decisions(directory, provider, env, dispatcher, admin, driver, hospital, queued):
    def history_status(client, proposal_id):
        return next(line for line in client.request("/chat") if line["proposalId"] == proposal_id)["proposalStatus"]

    def resources():
        board = dispatcher.request("/board")
        return ([(unit["id"], unit["available"]) for unit in board["units"]],
                [(site["id"], site["beds"]) for site in board["hospitals"]], board["queue"])

    before = resources()
    proposal = dispatcher.request("/chat", {"text": "Assign " + queued["id"]})
    proposal_id = proposal["proposalId"]
    path = "/chat/" + proposal_id
    check(history_status(dispatcher, proposal_id) == "pending", "new dispatch proposal is pending")
    admin.request(path + "/cancel", {}, 404)
    driver.request(path + "/cancel", {}, 403)
    hospital.request(path + "/confirm", {}, 403)
    Client(dispatcher.url).request(path + "/cancel", {}, 401)
    check(all(line["proposalId"] != proposal_id for line in admin.request("/chat")),
          "only the proposal owner can read or decide it")
    first = dispatcher.request(path + "/cancel", {})
    again = dispatcher.request(path + "/cancel", {})
    dispatcher.request(path + "/confirm", {}, 409)
    events = [e for e in dispatcher.request("/audit") if e["reference"] == proposal_id and e["topic"] == "Assistant cancellation"]
    check(first == again and len(events) == 1 and history_status(dispatcher, proposal_id) == "cancelled",
          "cancellation is durable, retry-safe and audited once")
    check(resources() == before and dispatcher.request("/incidents/" + queued["id"] + "/dispatches") == [],
          "cancelling a proposed assignment preserves the queue, fleet and hospital beds")

    draft = {"text": "Draft road collision at Liberty Market severity 4"}
    race_id = dispatcher.request("/chat", draft)["proposalId"]
    race_path = "/chat/" + race_id
    count = len(dispatcher.request("/board")["incidents"])
    with server(directory, provider, env) as second_address:
        other_session = Client(second_address)
        other_session.login("operator")
        check(history_status(other_session, proposal_id) == "cancelled", "a new API process reads the saved cancellation")
        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            confirm = pool.submit(dispatcher.request, race_path + "/confirm", {}, None)
            cancel = pool.submit(other_session.request, race_path + "/cancel", {}, None)
            confirm_code = confirm.result()[0]
            cancel_code = cancel.result()[0]
    won = confirm_code == 200
    check(sorted([confirm_code, cancel_code]) == [200, 409]
          and history_status(dispatcher, race_id) == ("confirmed" if won else "cancelled")
          and len(dispatcher.request("/board")["incidents"]) == count + int(won),
          "competing confirm and cancel requests across API processes commit one decision")

    if provider == "sqlite":
        expired_id = dispatcher.request("/chat", draft)["proposalId"]
        with contextlib.closing(sqlite3.connect(Path(directory) / "saferoute.db")) as sql:
            sql.execute("UPDATE chat_proposals SET created=? WHERE id=?", ("2000-01-01T00:00:00.000Z", expired_id))
            sql.commit()
        dispatcher.request("/chat/" + expired_id + "/confirm", {}, 409)
        dispatcher.request("/chat/" + expired_id + "/cancel", {}, 409)
        check(history_status(dispatcher, expired_id) == "expired", "elapsed proposals report expiry and reject either decision")


def chat_clarifications(directory, provider, env, dispatcher, admin, queued):
    def say(message, client=dispatcher):
        return client.request("/chat", {"text": message})

    def incidents():
        return dispatcher.request("/board")["incidents"]

    existing_ids = {i["id"] for i in incidents()}
    ambiguous = say("Draft road collision or fire at Liberty Market or Main Boulevard severity 2 or 5")
    check(ambiguous["kind"] == "clarification" and not ambiguous.get("proposalId"),
          "ambiguous location, type and severity produce a clarification")
    assert say("Liberty Market")["kind"] == "clarification"
    assert say("Show queue")["kind"] == "answer"
    assert say("Road collision")["kind"] == "clarification"
    with server(directory, provider, env) as address:
        resumed = Client(address)
        resumed.login("operator")
        proposal = say("4", resumed)
    check(proposal["kind"] == "proposal" and "Road collision at Liberty Market, severity 4" in proposal["text"]
          and {i["id"] for i in incidents()} == existing_ids,
          "follow-ups resume across processes and preserve resolved fields")
    dispatcher.request("/chat/" + proposal["proposalId"] + "/confirm", {})
    new_cases = [(i["kind"], i["node"], i["severity"]) for i in incidents() if i["id"] not in existing_ids]
    check(new_cases == [("Road collision", "incident", 4)],
          "confirmed clarified draft registers the displayed fields")

    assert say("Draft road collision at West Medical Centre severity 3 or 5")["kind"] == "clarification"
    assert say("severity 6")["kind"] == "clarification"
    corrected = say("severity 5")
    check(corrected["kind"] == "proposal" and "Road collision at West Medical Centre, severity 5" in corrected["text"],
          "site names do not become incident types and a severity range needs one valid choice")
    dispatcher.request("/chat/" + corrected["proposalId"] + "/cancel", {})
    assert say("Draft fire at Liberty Market")["kind"] == "clarification"
    fresh = say("Draft medical emergency severity 3")
    check(fresh["kind"] == "clarification" and "location" in fresh["text"], "a new draft starts with its own fields")
    say("reset")
    check(say("4")["kind"] == "help", "reset discards the pending clarification")

    if provider == "sqlite":
        with contextlib.closing(sqlite3.connect(Path(directory) / "saferoute.db")) as sql:
            sql.execute("INSERT INTO chat_context(owner,val) VALUES(?,?)", ("operator", "Draft fire at Main Boulevard"))
            sql.commit()
        legacy = say("2")
        check(legacy["kind"] == "proposal" and "Fire response at Main Boulevard, severity 2" in legacy["text"],
              "existing plain-text drafts can be completed after upgrade")
        dispatcher.request("/chat/" + legacy["proposalId"] + "/cancel", {})

    incident_id = queued["id"]
    default_plan = dispatcher.request("/incidents/" + incident_id + "/plan")
    fleet = dispatcher.request("/board")["units"]
    unit = next(u["id"] for u in fleet if u["available"] and u["id"] != default_plan["unitId"])
    assignment = say(f"Assign {unit} to {incident_id} with destination H-03")
    check(assignment["kind"] == "proposal" and unit in assignment["text"] and "H-03" in assignment["text"],
          "the assignment proposal uses the explicitly requested ambulance and hospital")
    assert say(f"Assign {unit} or {default_plan['unitId']} to {incident_id}")["kind"] == "clarification"
    admin.request(f"/admin/units/{unit}/availability", {"available": False})
    dispatcher.request("/chat/" + assignment["proposalId"] + "/confirm", {}, 409)
    check(next(i for i in incidents() if i["id"] == incident_id)["state"] == "Registered",
          "a named ambulance going off duty before confirmation leaves the case queued")
    dispatcher.request("/chat/" + assignment["proposalId"] + "/cancel", {})
    admin.request(f"/admin/units/{unit}/availability", {"available": True})
    refreshed = say(f"Assign {unit} to {incident_id} with destination H-03")
    dispatcher.request("/chat/" + refreshed["proposalId"] + "/confirm", {})
    assigned = next(i for i in incidents() if i["id"] == incident_id)
    check(assigned["unitId"] == unit and assigned["hospitalId"] == "H-03"
          and say("Explain the dispatch for " + incident_id)["kind"] == "answer",
          "confirmed resources match the proposal and a dispatch explanation is read-only")
    dispatcher.request(f"/incidents/{incident_id}/state", {"state": "Cancelled", "revision": assigned["revision"]})


def scenario(directory,provider,env):
    with server(directory,provider,env) as address:
        admin=Client(address);admin.login("admin")
        def add(name,role,resource=None):
            admin.request("/admin/users",dict(username=name,password=PASS,role=role,resourceId=resource))
            client=Client(address);client.login(name);return client
        dispatcher=add("operator","Dispatcher")
        driver=add("driver","Driver","AMB-01")
        other_driver=add("other","Driver","AMB-03")
        hospital=add("west","Hospital","H-02")
        alternate=add("garden","Hospital","H-03")
        anon=Client(address)
        anon.request("/board",status=401)
        driver.request("/chat",{"text":"Fleet"},403)
        hospital.request("/incidents",{},403)
        check(True,"role authorization on board, assistant and registration")
        const_map=dispatcher.request("/map")
        check(len(const_map["sites"])>=200 and len(const_map["roads"])>500,"service graph and directed streets")
        board=dispatcher.request("/board")
        check(board["weightSource"]=="Random Forest","Python service supplies current graph weights")
        assert board["database"]==provider
        def incident(severity=3,node="incident",req=None):
            return dispatcher.request("/incidents",dict(node=node,kind="Road collision",severity=severity,actionKey=req or action()))
        req=action()
        one=incident(3,req=req);two=incident(5);three=incident(5)
        check(incident(3,req=req)["id"]==one["id"] and dispatcher.request("/board")["queue"]==[two["id"],three["id"],one["id"]],"retry-safe registration and severity/FIFO priority")
        dispatcher.request("/incidents",dict(node="missing",kind="Road collision",severity=2,actionKey=action()),400)
        def plan(item,client=dispatcher,query=""): return client.request("/incidents/"+item["id"]+"/plan"+query)
        def payload(p,item,**options):return dict(token=p["token"],revision=item["revision"],actionKey=action(),**options)
        isolated=incident(node="isolated");check(plan(isolated)["status"]=="no_ambulance","unreachable incident stays queued")
        p1,p2=plan(one),plan(two)
        check(p1["unitId"]=="AMB-01" and p1["hospitalId"]=="H-02" and abs(p1["dijkstra"]["toPatient"]["minutes"]-p1["astar"]["toPatient"]["minutes"])<1e-8,"eligible unit, eligible facility and equal routing costs")
        b1,b2=payload(p1,one),payload(p2,two)
        # A second API process owns its own database connection and lock.
        with server(directory,provider,env) as parallel:
            d2=Client(parallel);d2.login("operator")
            jobs=[(dispatcher,one,b1),(d2,two,b2)]
            def submit(job):
                cli,item,body=job
                return cli.request("/incidents/"+item["id"]+"/confirm",body,status=None)
            with concurrent.futures.ThreadPoolExecutor(2) as pool: results=list(pool.map(submit,jobs))
        codes=[r[0] for r in results];check(sorted(codes)==[200,409],"two concurrent servers reserve the same unit and bed exactly once")
        won=codes.index(200);current=results[won][1];id=current["id"];path="/incidents/"+id
        expected=[b1,b2][won]
        check(dispatcher.request(path+"/confirm",expected)["id"]==id and next(h["beds"] for h in admin.request("/board")["hospitals"] if h["id"]=="H-02")==3,"retrying confirmed dispatch never costs a second bed")
        case=lambda:next(i for i in dispatcher.request("/board")["incidents"] if i["id"]==id)
        def state(who,name,code=200):
            return who.request(path+"/state",dict(state=name,revision=case()["revision"]),code)
        other_driver.request(path+"/state",dict(state="EnRoute",revision=case()["revision"]),403)
        other_driver.request(path+"/plan",status=403)
        check(other_driver.request("/board")["incidents"]==[],"other drivers cannot see or advance the assignment")
        state(driver,"HospitalArrived",409);state(driver,"EnRoute");state(driver,"AtScene");state(driver,"Transporting",409)
        alert=hospital.request("/board")["incidents"][0]
        check("severity" in alert and "etaMinutes" in alert and "node" not in alert and "kind" not in alert,"minimal pre-arrival notice excludes location and incident description")
        oldcap=hospital.request("/board")["hospitals"][0]
        hospital.request(path+"/decision",dict(decision="Reject",revision=alert["revision"]))
        check(case()["decision"]=="Reselect" and case()["unitId"]=="AMB-01" and case()["hospitalId"] is None,"rejection preserves the unit and waits for dispatcher confirmation")
        hospital.request("/hospitals/H-02/capacity",dict(beds=8,er=True,updated=oldcap["updated"]),409)
        altplan=plan(case(),query="?hospitalId=H-03")
        dispatcher.request(path+"/confirm",payload(altplan,case(),hospitalId="H-03",reason="Facility confirmed alternate destination"))
        alternate.request(path+"/decision",dict(decision="Accept",revision=case()["revision"]))
        state(driver,"Transporting");driver.request("/driver/position",dict(node="incident"))
        state(driver,"HospitalArrived");state(dispatcher,"Closed");state(dispatcher,"Cancelled",409)
        after=dispatcher.request("/board")
        check(next(u["available"] for u in after["units"] if u["id"]=="AMB-01") and next(h["beds"] for h in after["hospitals"] if h["id"]=="H-02")==4 and next(h["beds"] for h in after["hospitals"] if h["id"]=="H-03")==5,"complete handoff releases ambulance, restores declined capacity and consumes admitted bed")
        draft=dispatcher.request("/chat",{"text":"Draft road collision at Liberty Market"})
        check(draft["kind"]=="clarification","assistant asks for missing severity")
        count=len(after["incidents"])
        proposal=dispatcher.request("/chat",{"text":"severity 4"})
        check(proposal["kind"]=="proposal" and len(dispatcher.request("/board")["incidents"])==count,"chat draft waits for explicit confirmation")
        confirm="/chat/"+proposal["proposalId"]+"/confirm"
        dispatcher.request(confirm,{});dispatcher.request(confirm,{})
        check(len(dispatcher.request("/board")["incidents"])==count+1,"assistant confirmation is idempotent")
        dispatcher.request("/chat/"+proposal["proposalId"]+"/cancel",{},409)
        check(any(line["proposalId"]==proposal["proposalId"] and line["proposalStatus"]=="confirmed" for line in dispatcher.request("/chat")),
              "confirmed proposals retain their final status and cannot be cancelled")
        chat_decisions(directory, provider, env, dispatcher, admin, driver, hospital, three)
        chat_clarifications(directory, provider, env, dispatcher, admin, three)
        check("expanded" in dispatcher.request("/chat",{"text":"Explain route "+id})["text"],"assistant explains the recorded route")
        decisions=dispatcher.request(path+"/dispatches")
        check(len(decisions)==2 and decisions[0]["plan"]["dijkstra"]["toHospital"]["minutes"]>0 and decisions[1]["plan"]["hospitalId"]=="H-02","original and replacement dispatch decisions survive handoff")
        admin.request("/admin/model",{"model":"static"})
        dispatcher.request("/roads",dict(**{"from":"junction","to":"incident"},blocked=True))
        result=dispatcher.request("/routes?from=depot&to=incident")
        check(result["minutes"]==9 and result["path"]==["depot","incident"],"road closure updates the operating graph")
        extension=dict(sites=[dict(id="north-gate",label="North Gate",latitude=31.561,longitude=74.351)],roads=[dict(**{"from":"incident","to":"north-gate"},lengthKm=.3,speedKph=30,blocked=False)])
        admin.request("/admin/graph",extension)
        invalid=dict(sites=[],roads=[dict(extension["roads"][0],lengthKm=-1)])
        admin.request("/admin/graph",invalid,400)
        check(dispatcher.request("/routes?from=incident&to=north-gate")["minutes"]==.6,"validated map updates persist atomically and invalid imports leave routes intact")
        check("Response minutes" in dispatcher.request("/reports/incidents.csv") and id in dispatcher.request("/reports/incidents.csv"),"CSV history contains completed response")
        lab=dispatcher.request("/analytics")
        check(lab["evaluation"]["train"]>lab["evaluation"]["test"]>0 and len(lab["network"]["scenarios"])==4,"model holdout and four measured network scenarios")
        series=lab["series"][0]["name"]
        sample=dispatcher.request("/analytics/interval?series="+series+"&first=2&last=4")
        check(sample["samples"]==3 and sample["averageKph"]>0,"segment tree interval query")
        bench=dispatcher.request("/analytics/benchmark?size=10000")
        check(abs(bench["results"][0]["minutes"]-bench["results"][1]["minutes"])<1e-6,"10,000-node benchmark agrees on shortest path")
        operator=next(u for u in admin.request("/admin/users") if u["username"]=="operator")
        admin.request("/admin/users/operator",dict(role="Dispatcher",active=False,resourceId=None,password=None,revision=operator["revision"]))
        dispatcher.request("/board",status=401)
        check(True,"deactivation invalidates an existing session")
    with server(directory,provider,{**env,"SAFEROUTE_PREDICTION":"off"}) as address:
        admin=Client(address);admin.login("admin")
        board=admin.request("/board")
        check(any(i["id"]==id and i["state"]=="Closed" for i in board["incidents"]),"dispatch history survives application restart")
        model=admin.request("/admin/model",{"model":"forest"})
        check(model["source"]=="Static fallback" and admin.request("/routes?from=depot&to=incident")["reachable"],"predictor outage falls back to static graph")
    if provider=="sqlite":
        with contextlib.closing(sqlite3.connect(Path(directory)/"saferoute.db")) as db:
            hashes=[r[0] for r in db.execute("SELECT hash_value FROM accounts")]
            check(len(hashes)==len(set(hashes)) and all(PASS not in h for h in hashes),"salted account hashes persisted in SQL")
            check(db.execute("PRAGMA integrity_check").fetchone()[0]=="ok" and not db.execute("PRAGMA foreign_key_check").fetchall(),"database integrity after concurrent dispatch and restart")
            legacy_hash=db.execute("SELECT hash_value FROM accounts WHERE username='admin'").fetchone()[0]
        legacy=Path(directory)/"legacy"
        legacy.mkdir()
        original=json.dumps([dict(Username="existing",Role="Admin",PasswordHash=legacy_hash)])
        (legacy/"accounts.json").write_text(original,encoding="utf8")
        with server(str(legacy),provider,{"SAFEROUTE_ADMIN_PASSWORD":""}) as url:
            acct=Client(url);acct.login("existing")
            check(acct.request("/auth/me")["role"]=="Admin" and (legacy/"accounts.json").read_text(encoding="utf8")==original,"legacy account imports without changing its password or source file")


if __name__=="__main__":
    if not DLL.exists(): raise SystemExit("Build the API in Release first.")
    temp_root=Path(tempfile.gettempdir()).resolve()
    work=temp_root/("saferoute-workflow-"+uuid.uuid4().hex)
    work.mkdir()
    try:
        with test_database("--mysql" in sys.argv) as (provider,settings):
            scenario(str(work),provider,settings)
    finally:
        if work.resolve().parent==temp_root and work.name.startswith("saferoute-workflow-"):
            for retry in range(10):
                try: shutil.rmtree(work);break
                except PermissionError:
                    if retry==9: raise
                    time.sleep(.2)
    print(checks,"workflow checks passed.")
