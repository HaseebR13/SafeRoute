"""Loopback prediction service. Serve the trained model with Python's standard library."""
import json
import sys
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MODEL = json.loads(Path(__file__).with_name("traffic_model.json").read_text(encoding="utf8"))
PKT = timezone(timedelta(hours=5))


def weights(request):
    stamp = datetime.fromisoformat(request["timestamp"]).astimezone(PKT)
    slot = (288 if stamp.weekday()>=5 else 0) + stamp.hour*12 + stamp.minute//5
    model = request["model"]
    if model not in ("baseline","forest"):
        raise ValueError("Unknown model")
    rows = []
    for edge in request["edges"]:
        limit = edge["speedKph"]
        # Interpolate custom road classes by scaling the closest trained speed class.
        key = min(MODEL[model],key=lambda k:abs(float(k)-limit))
        speed = MODEL[model][key] if model=="baseline" else MODEL[model][key][slot]
        rows.append(dict(edge_id=edge["from"]+"/"+edge["to"],from_node=edge["from"],to_node=edge["to"],
                         length_m=round(edge["lengthKm"]*1000,3),pred_speed_kmh=min(limit,speed*limit/float(key)),
                         timestamp=stamp.isoformat()))
    return rows


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*_):
        pass

    def do_POST(self):
        if self.path != "/weights":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length",0))
            if not 0 < length <= 4_000_000:
                raise ValueError("Request size out of range")
            output = json.dumps(weights(json.loads(self.rfile.read(length)))).encode()
        except (KeyError,ValueError,TypeError) as error:
            self.send_error(400,str(error))
            return
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.send_header("Content-Length",str(len(output)))
        self.end_headers()
        self.wfile.write(output)


if __name__=="__main__":
    import threading
    http = ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1]) if len(sys.argv)>1 else 0),Handler)
    print(http.server_port,flush=True)
    if "--managed" in sys.argv:
        def stop_with_parent():
            sys.stdin.read()
            http.shutdown()
        threading.Thread(target=stop_with_parent,daemon=True).start()
    http.serve_forever()
