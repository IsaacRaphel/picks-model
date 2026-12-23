import json,re,math,sys
import numpy as np
exec(open('research/helpers.py').read())
G=json.load(open('data/games.json'))
rows=[]
for g in G:
    if g['spread_result'] not in('W','L','P'): continue
    s=pts(g.get('final') or '')
    if not s: continue
    f=dict(g.get('features') or {}); m=mktline(g)
    if m is None: continue
    a,h=s; y=h-a+m
    mp=mktprob(g); q=re.findall(r'(\d+(?:\.\d+)?)\s*%',g.get('model_ml') or '')
    pm=None
    if q:
        p=float(q[-1])/100; pm=p if g.get('ml_side')=='home' else 1-p
    ml=modline(g)
    def d(k1,k2):
        u,v=f.get(k1),f.get(k2)
        return None if u is None or v is None else u-v
    neu=bool(f.get('neutral')) or (' vs ' in g['matchup'])
    x={
     'hot':d('last5_margin_home','last5_margin_away'),
     'crunch':d('games_last7_home','games_last7_away'),
     'rest':d('rest_home','rest_away'),
     'keyout':d('key_out_home','key_out_away'),
     'rgap':None if f.get('rating_line') is None else -(f['rating_line']-m),
     'mgap':None if ml is None else -(ml-m),
     'homefav':(1.0 if m<0 else -1.0 if m>0 else 0.0),
     'home':0.0 if neu else 1.0,
     'smallhf':1.0 if (not neu and -3.5<=m<0) else 0.0,
     'nbabig':1.0 if (g['league']=='NBA' and not neu and m<=-8) else 0.0,
     'pub':None if f.get('public_bets_pct_home') is None else (f['public_bets_pct_home']-50)/10,
     'move':None if f.get('open_line_home') is None else f['open_line_home']-m,
    }
    rows.append(dict(date=g['date'],lg=g['league'],y=y,x=x,mp=mp,pm=pm,hw=1 if h>a else 0,tie=(a==h),pick=g['spread_side']))
FEATS=list(rows[0]['x'].keys()); LGS=['NFL','NBA','CFB','CBB']
def mat(rs,feats,pool):
    X=np.array([[ (r['x'][k] if r['x'][k] is not None else 0.0) for k in feats] for r in rs],float)
    if pool:
        L=np.array([[1.0 if r['lg']==l else 0.0 for l in LGS] for r in rs])
        X=np.hstack([X]+[X*L[:,[j]] for j in range(len(LGS))])
    return X
def fit(rs,feats,lam,lamL,pool):
    X=mat(rs,feats,pool);y=np.array([r['y'] for r in rs])
    sd=X.std(0);sd[sd==0]=1;Xs=X/sd
    k=len(feats);pen=np.array([lam]*k+([lamL]*(k*len(LGS)) if pool else []))
    b=np.linalg.solve(Xs.T@Xs+np.diag(pen)*len(rs),Xs.T@y)
    return b/sd
def pred(rs,feats,b,pool): return mat(rs,feats,pool)@b
def evals(rs,yh,thr=0.0):
    y=np.array([r['y'] for r in rs]);mae_m=np.mean(np.abs(y));mae_v=np.mean(np.abs(y-yh))
    sel=np.abs(yh)>thr; w=np.sum((np.sign(yh)==np.sign(y))&(y!=0)&sel); l=np.sum((np.sign(yh)!=np.sign(y))&(y!=0)&sel)
    return dict(n=len(rs),mae_mkt=round(mae_m,3),mae_v1=round(mae_v,3),w=int(w),l=int(l),pct=round(100*w/max(w+l,1),1))
tr=[r for r in rows if r['date']<='2026-12-13'];te=[r for r in rows if '2026-12-14'<=r['date']<='2026-12-21']
# inner CV on training: fold A train <=Dec6 test Dec7-13 ; fold B <=Nov29 test Nov30-Dec6
folds=[('2026-12-06','2026-12-13'),('2026-11-29','2026-12-06'),('2026-11-22','2026-11-29')]
grid=[];variants=0
for pool in (False,True):
  for lam in (0.01,0.03,0.1,0.3,1.0,3.0,10.0,30.0,100.0):
    for lamL in ((1.0,3.0) if pool else (None,)):
      variants+=1;err=[]
      for a,bnd in folds:
        t1=[r for r in tr if r['date']<=a];t2=[r for r in tr if a<r['date']<=bnd]
        b=fit(t1,FEATS,lam,lamL,pool);yh=pred(t2,FEATS,b,pool);err.append(np.mean(np.abs(np.array([r['y'] for r in t2])-yh))-np.mean(np.abs([r['y'] for r in t2])))
      grid.append((np.mean(err),pool,lam,lamL))
grid.sort(key=lambda t:t[0]);best=grid[0]
print('variants',variants);print('best cv (v1 MAE minus market MAE, neg=better):',[(round(e,3),p,l,ll) for e,p,l,ll in grid[:5]]);print('worst',[(round(e,3),p,l,ll) for e,p,l,ll in grid[-2:]])
_,pool,lam,lamL=best
b=fit(tr,FEATS,lam,lamL,pool)
print('weights (pts per unit, global):',{k:round(float(v),3) for k,v in zip(FEATS,b[:len(FEATS)])})
yh=pred(te,FEATS,b,pool)
print('PRACTICE WEEK Dec14-21:',evals(te,yh),'| thr0.5',evals(te,yh,0.5),'| thr1',evals(te,yh,1.0))
print('SAC actual picks same games:',sum(1 for r in te if (r['pick']=='home')==(r['y']>0) and r['y']!=0),'-',sum(1 for r in te if (r['pick']=='home')!=(r['y']>0) and r['y']!=0))
print('yhat spread: mean abs',round(float(np.mean(np.abs(yh))),2),'max',round(float(np.max(np.abs(yh))),2))
# win chance
def lg(p):p=min(max(p,0.01),0.99);return math.log(p/(1-p))
def sg(z):return 1/(1+math.exp(-z))
trp=[(r,yv) for r,yv in zip(tr,pred(tr,FEATS,b,pool)) if r['mp'] is not None and not r['tie']]
tep=[(r,yv) for r,yv in zip(te,yh) if r['mp'] is not None and not r['tie']]
best_ab=None
for a in np.arange(0,0.61,0.05):
  for c in np.arange(0,0.16,0.01):
    s=0
    for r,yv in trp:
        z=lg(r['mp'])+(a*(lg(r['pm'])-lg(r['mp'])) if r['pm'] is not None else 0)+c*yv;s+=(sg(z)-r['hw'])**2
    s/=len(trp)
    if best_ab is None or s<best_ab[0]: best_ab=(s,a,c)
print('win-chance blend (train): weight on our chance',round(best_ab[1],2),'pts->logit',round(best_ab[2],3))
bm=np.mean([(r['mp']-r['hw'])**2 for r,_ in tep]);bs=np.mean([((r['pm'] if r['pm'] is not None else r['mp'])-r['hw'])**2 for r,_ in tep])
bv=np.mean([(sg(lg(r['mp'])+(best_ab[1]*(lg(r['pm'])-lg(r['mp'])) if r['pm'] is not None else 0)+best_ab[2]*yv)-r['hw'])**2 for r,yv in tep])
print('PRACTICE Brier: market',round(bm,4),'old SAC',round(bs,4),'v1',round(bv,4),'n',len(tep))
json.dump(dict(variants=variants,best=dict(pool=pool,lam=lam,lamL=lamL),weights={k:float(v) for k,v in zip(FEATS,b[:len(FEATS)])},test=evals(te,yh),test1=evals(te,yh,1.0),brier=dict(mkt=bm,sac=bs,v1=bv,n=len(tep)),wc=best_ab[1:]),open('research/v1_dry_run_results.json','w'),default=float)
