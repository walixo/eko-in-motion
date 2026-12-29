"""Read a height for every building from the Google raster."""
from common import *
import pyarrow.parquet as pq
from rasterio.warp import transform
t=pq.read_table(WORK/'bld.pq');g=shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False))
d=np.load(WORK/'h.npz');H=d['h'];X0,Y0,X1,Y1,R=d['b']
c=shapely.get_coordinates(shapely.point_on_surface(g));P,ix=shapely.get_coordinates(shapely.get_exterior_ring(shapely.get_geometry(g,0)),return_index=True)
def samp(q):
  x,y=transform('EPSG:4326','EPSG:32631',q[:,0],q[:,1]);i=((Y1-np.array(y))//R).astype(int).clip(0,H.shape[0]-1);j=((np.array(x)-X0)//R).astype(int).clip(0,H.shape[1]-1);return H[i,j]
s0=samp(c);s1=samp(c[ix]+(P-c[ix])*.55)
m=np.zeros(len(g));n=np.zeros(len(g));np.add.at(m,ix,s1);np.add.at(n,ix,1);mx=s0.copy();np.maximum.at(mx,ix,s1)
mean=(m+s0)/(n+1);h=mx;np.save(WORK/'gh.npy',h)
