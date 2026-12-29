"""Shared helpers. Local coordinates are metres: x east, z south, from 3.38 E 6.50 N."""
import json,math,os
from pathlib import Path
import numpy as np,shapely
ROOT=Path(__file__).resolve().parent.parent
WORK=ROOT/'work'      # downloads, ignored by Git
WEB=ROOT/'web'
RELEASE='2026-12-16.0'      # Overture keeps only recent releases; see docs.overturemaps.org for the current one
LON,LAT=3.38,6.50;KX=111320*math.cos(math.radians(LAT));KY=110574
P=lambda x,y:((x-LON)*KX,-(y-LAT)*KY)
def proj(g): return shapely.transform(g,lambda a:np.column_stack([(a[:,0]-LON)*KX,-(a[:,1]-LAT)*KY]))
nm=lambda r:(r['names'] or {}).get('primary')
def dump(path,rows):
  path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
  s='[\n'+',\n'.join(json.dumps(r,separators=(',',':'),ensure_ascii=False) for r in rows)+'\n]\n';path.write_text(s,encoding='utf-8');print(path.relative_to(ROOT),len(rows),'rows',round(len(s)/1e6,2),'MB')
def enc(pts):
  """Whole metres, each point stored as the step from the one before."""
  o=[];px=pz=0
  for x,z in pts: x=round(x);z=round(z);o+= [x-px,z-pz];px,pz=x,z
  return o
