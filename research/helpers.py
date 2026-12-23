import re,math
def wil(w,n,z=1.96):
    if n==0: return (0,0)
    p=w/n;d=1+z*z/n;c=p+z*z/(2*n);m=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n));return ((c-m)/d,(c+m)/d)
def rec(rows,key='spread_result'):
    c=Counter(r[key] for r in rows);w,l,p=c['W'],c['L'],c['P'];n=w+l
    lo,hi=wil(w,n);return dict(w=w,l=l,p=p,n=n,pct=round(100*w/n,1) if n else None,lo=round(100*lo,1),hi=round(100*hi,1))
def pts(f):
    try:
        a,b=f.split(',')[:2];x=re.findall(r'(\d+)\s*$',a.strip());y=re.findall(r'(\d+)\s*(?:\(|$)',b.strip())
        y=re.findall(r'(\d+)',b);x=re.findall(r'(\d+)',a)
        return int(x[-1]),int(y[-1])
    except Exception: return None

def parse_line(txt,g):
    if not txt: return None
    m=re.match(r'\s*([A-Za-z0-9&\.\' -]+?)\s+([+-]?\d+(?:\.\d+)?|PK|pk)\b',txt)
    if not m: return None
    lab=m.group(1).strip();v=0.0 if m.group(2).lower()=='pk' else float(m.group(2))
    parts=g['id'].split('-');home=parts[-1];away=parts[-2]
    if lab==home: return v
    if lab==away: return -v
    return None
def mktline(g):
    f=g.get('features') or {}
    if f.get('mkt_line_home') is not None: return f['mkt_line_home']
    return parse_line(g.get('spread_pick'),g)
def modline(g):
    f=g.get('features') or {}
    if f.get('model_line_home') is not None: return f['model_line_home']
    return parse_line(g.get('model_spread'),g)
def ml2p(o):
    o=float(o);return -o/(-o+100) if o<0 else 100/(o+100)
def mktprob(g):
    f=g.get('features') or {}
    if f.get('mkt_prob_home') is not None: return f['mkt_prob_home']
    parts=g['id'].split('-');home=parts[-1];away=parts[-2];ps=[]
    for k in ('dk_ml','fd_ml'):
        t=g.get(k) or '';d={}
        for lab,o in re.findall(r'([A-Za-z0-9&\.]+)\s+([+-]\d+)',t): d[lab]=ml2p(o)
        if home in d and away in d: ps.append(d[home]/(d[home]+d[away]))
    return round(sum(ps)/len(ps),3) if ps else None

