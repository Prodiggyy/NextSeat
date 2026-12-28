
"""Optional, run in a fresh Python process with bpy 4.3.0. Writes five transparent chairs to a new folder."""
import bpy as b, math as m
from mathutils import Vector
from pathlib import Path
root=Path("rendered-chairs").resolve()
root.mkdir(parents=True,exist_ok=False)
b.ops.wm.read_factory_settings(use_empty=True)
s=b.context.scene
s.render.engine='CYCLES'
s.cycles.samples=28
s.cycles.max_bounces=5
s.cycles.use_denoising=True
s.render.resolution_x=620
s.render.resolution_y=760
s.render.film_transparent=True
s.render.image_settings.file_format="PNG"
s.render.image_settings.color_mode="RGBA"
s.view_settings.view_transform="AgX"
s.view_settings.look="AgX - High Contrast"
world=b.data.worlds.new("Studio")
s.world=world
world.use_nodes=True
bg=world.node_tree.nodes.get("Background")
bg.inputs[0].default_value=(.64,.67,.84,1)
bg.inputs[1].default_value=.34
def point(o,loc=(0,0,1)):
    o.rotation_euler=(Vector(loc)-o.location).to_track_quat('-Z','Y').to_euler()
def box(name,loc,w,h,power,rgb=(1,1,1)):
    b.ops.object.light_add(type="AREA",location=loc)
    q=b.context.object
    q.data.shape='RECTANGLE'
    q.data.size=w
    q.data.size_y=h
    q.data.energy=power
    q.data.color=rgb
    point(q)
box("Key",(-3,-4,5),2,4,285,(1,.95,.89))
box("Rim",(2,2,3.4),1,3,270,(.85,.87,1))
box("Fill",(3,-3,1.5),.55,3,42)
box("Edge",(-3,.5,1),.4,4,46)
def mat(name,c,rough,metal=0):
    a=b.data.materials.new(name)
    a.use_nodes=True
    p=a.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    return a,p
fabric,up=mat('Upholstery',(.096,.027,.60),.42)
up.inputs['Sheen Weight'].default_value=.06
up.inputs['Coat Weight'].default_value=.1
n=fabric.node_tree.nodes.new('ShaderNodeTexNoise')
n.inputs['Scale'].default_value=215
n.inputs['Detail'].default_value=2
bump=fabric.node_tree.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value=.22
bump.inputs['Distance'].default_value=.0018
fabric.node_tree.links.new(n.outputs['Fac'],bump.inputs['Height'])
fabric.node_tree.links.new(bump.outputs[0],up.inputs['Normal'])
steel,_=mat('Tubular steel',(.32,.31,.36),.128,1)
rubber,_=mat('Glides',(.025,.019,.039),.34)
def rounded(xyz,dims,r,material,tilt=0):
    b.ops.mesh.primitive_cube_add(size=1,location=xyz)
    o=b.context.object
    o.dimensions=dims
    b.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.rotation_euler[0]=tilt
    o.data.materials.append(material)
    f=o.modifiers.new("Radius","BEVEL")
    f.width=r
    f.segments=8
    o.modifiers.new('Normals','WEIGHTED_NORMAL')
    for face in o.data.polygons:face.use_smooth=True
    return o
def tubing(coords,r,material):
    c=b.data.curves.new("Rail",'CURVE')
    c.dimensions='3D'
    c.bevel_depth=r;c.bevel_resolution=5;c.resolution_u=6;c.use_fill_caps=True
    curve=c.splines.new("POLY")
    curve.points.add(len(coords)-1)
    for p,co in zip(curve.points,coords):p.co=(*co,1)
    o=b.data.objects.new("Leg",c)
    s.collection.objects.link(o)
    o.data.materials.append(material)
for sign in (-1,1):
    x=sign*.52
    path=[(x,.49,.061),(x,-.43,.061)]
    for j in range(1,17):
        a=j*m.pi/32
        path.append((x,-.43-.135*m.sin(a),.196-.135*m.cos(a)))
    path.append((x,-.525,.86))
    for j in range(1,17):
        a=j*m.pi/32
        path.append((x,-.385-.14*m.cos(a),.86+.145*m.sin(a)))
    path += [(x,.36,1.005)]
    for j in range(1,17):
        a=j*m.pi/32
        path.append((x,.36+.148*m.sin(a),1.15-.145*m.cos(a)))
    path.extend([(x,.62,1.96)])
    tubing(path,.041,steel)
    for y in (-.36,.37):
        rounded((x,y,.032),(.10,.18,.064),.026,rubber)
    tubing([(x,.475,.061),(x,.505,.061)],.042,rubber)
tubing([(-.52,.48,.061),(.52,.48,.061)],.041,steel)
for y in (-.29,.24):
    tubing([(-.52,y,.99),(.52,y,.99)],.03,steel)
rounded((0,-.052,1.125),(1.285,1.12,.185),.09,fabric)
tilt=-.142
def back(x,y,z):
    return (x,.48+y*m.cos(tilt)-z*m.sin(tilt),1.743+y*m.sin(tilt)+z*m.cos(tilt))
rounded(back(0,0,0),(1.32,.196,.80),.097,fabric,tilt)
for j in range(8):
    x=(j-3.5)*.154
    rounded((x,-.05,1.157),(.170,1.077,.167),.081,fabric)
    rounded(back(x,-.051,0),(.17,.16,.755),.079,fabric,tilt)
floor=rounded((0,0,-.04),(25,25,.08),.01,mat('Floor',(.49,.46,.58),.98)[0])
floor.visible_camera=False
b.ops.object.camera_add(location=(0,-8,3.9))
cam=b.context.object
s.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=2.59
for name,a,color in [('iris',-32,(.090,.016,.445)),('center',-6,(.090,.016,.445)),('stone',32,(.54,.52,.50)),('open',-32,(.54,.52,.50)),('mint',-32,(.50,.80,.094))]:
    ang=m.radians(a)
    cam.location=(m.sin(ang)*8,-m.cos(ang)*8,4.12)
    point(cam,(0,0,1.085))
    up.inputs['Base Color'].default_value=(*color,1)
    s.render.filepath=str(root/(name+'.png'))
    b.ops.render.render(write_still=True)


