"""Generate repeatable synthetic road observations and evaluate two speed predictors."""
import csv
import json
import math
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).parent
START = datetime(2026, 1, 12, tzinfo=timezone(timedelta(hours=5)))
ROADS = [("depot/junction",36), ("junction/incident",30), ("incident/hospital-west",24),
         ("g00-00/g00-01",48), ("g00-00/g01-00",42), ("depot/incident",20)]


def features(stamp, limit):
    hour = stamp.hour + stamp.minute / 60
    angle = hour * math.tau / 24
    return [round(math.sin(angle),5), round(math.cos(angle),5), int(stamp.weekday() >= 5), limit]


def observations():
    rng = random.Random(2901)
    rows = []
    for slot in range(14 * 48):
        stamp = START + timedelta(minutes=30*slot)
        hour = stamp.hour + stamp.minute / 60
        peak = max(math.exp(-((hour-8.5)/2.0)**2), math.exp(-((hour-17.75)/2.7)**2))
        for road,limit in ROADS:
            count = max(2, round(13+peak*(36 if stamp.weekday()<5 else 13)+rng.gauss(0,3)))
            speed = round(max(6,min(limit,limit*(1.04-count*.0106)+rng.gauss(0,1.35))),2)
            rows.append((stamp,road,limit,count,speed))
    return rows


class Forest:
    """Bootstrap regression trees with random feature subsets and squared-error splits."""
    def __init__(self, x, y):
        self.x, self.y, self.rng = x, y, random.Random(314)
        self.trees = [self.grow(self.rng.choices(range(len(y)),k=len(y)),0) for _ in range(17)]

    def grow(self, sample, depth):
        y = self.y
        total = sum(y[i] for i in sample)
        avg = total / len(sample)
        if depth >= 9 or len(sample) < 16:
            return avg
        best, split = -math.inf, None
        for field in self.rng.sample(range(4),3):
            ordered = sorted(sample,key=lambda i:self.x[i][field])
            left = 0
            for j in range(1,len(ordered)):
                left += y[ordered[j-1]]
                if j < 5 or len(ordered)-j < 5:
                    continue
                a,b = self.x[ordered[j-1]][field],self.x[ordered[j]][field]
                if a == b:
                    continue
                gain = left*left/j+(total-left)**2/(len(ordered)-j)-total**2/len(ordered)
                if gain > best:
                    best,split = gain,(field,(a+b)/2)
        if split is None or best <= 0:
            return avg
        field,threshold = split
        low,high = [],[]
        for i in sample:
            (low if self.x[i][field]<=threshold else high).append(i)
        return [field,threshold,self.grow(low,depth+1),self.grow(high,depth+1)]

    def predict(self, x):
        def tree_value(tree):
            while isinstance(tree,list):
                field,threshold,low,high = tree
                tree = low if x[field] <= threshold else high
            return tree
        return mean(tree_value(tree) for tree in self.trees)


def metrics(target, predictions):
    errors = [a-b for a,b in zip(target,predictions)]
    residual = sum(e*e for e in errors)
    target_mean = mean(target)
    total = sum((v-target_mean)**2 for v in target)
    return dict(mae=round(mean(map(abs,errors)),3),rmse=round(math.sqrt(residual/len(errors)),3),
                r2=round(1-residual/total,4))


def main():
    data = observations()
    with (ROOT/"traffic.csv").open("w",encoding="utf8",newline="") as stream:
        writer=csv.writer(stream)
        writer.writerow(["segment","sample","timestamp","vehicle_count","speed","source"])
        for i,(stamp,road,_,count,speed) in enumerate(data):
            writer.writerow([road,i//len(ROADS),stamp.isoformat(),count,speed,"simulated"])
    cutoff = START + timedelta(days=11)
    train = [r for r in data if r[0]<cutoff]
    test = [r for r in data if r[0]>=cutoff]
    avg = {str(limit):mean(r[4] for r in train if r[2]==limit) for _,limit in ROADS}
    x = [features(r[0],r[2]) for r in train]
    y = [r[4] for r in train]
    try:
        from sklearn.ensemble import RandomForestRegressor
        forest = RandomForestRegressor(n_estimators=32,max_depth=9,min_samples_leaf=4,max_features=.75,random_state=314,n_jobs=1).fit(x,y)
        predict = lambda rows: forest.predict(rows).tolist()
        engine = "scikit-learn"
    except ImportError:
        forest = Forest(x,y)
        predict = lambda rows: [forest.predict(row) for row in rows]
        engine = "bundled regression forest"
    scores = {"baseline":metrics([r[4] for r in test],[avg[str(r[2])] for r in test]),
              "forest":metrics([r[4] for r in test],predict([features(r[0],r[2]) for r in test]))}
    lookup = {}
    for _,limit in ROADS:
        calendar = [START+timedelta(days=day,minutes=5*slot) for day in (0,5) for slot in range(288)]
        lookup[str(limit)] = [round(min(limit,max(4,value)),3) for value in predict([features(stamp,limit) for stamp in calendar])]
    report = dict(version="lahore-sim-v1",source="simulated",engine=engine,train=len(train),test=len(test),
                  split=cutoff.isoformat(),start=START.isoformat(),end=data[-1][0].isoformat(),metrics=scores)
    (ROOT/"traffic_model.json").write_text(json.dumps(dict(report=report,baseline=avg,forest=lookup),separators=(",",":")),encoding="utf-8")
    print(json.dumps(report,indent=2))


if __name__=="__main__":
    main()
