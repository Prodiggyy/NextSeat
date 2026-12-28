"""Original upholstery and tiered seating. Run with Python 3.11 and bpy 4.3."""
import argparse
import math
import os
import sys
from math import pi, cos, sin, exp, radians
from pathlib import Path

if os.environ.get("BPY_PATH"):
    sys.path.insert(0, os.environ["BPY_PATH"])
import bpy
from mathutils import Vector, Matrix

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--width", type=int, default=2160)
parser.add_argument("--height", type=int, default=1296)
parser.add_argument("--samples", type=int, default=16)
parser.add_argument("--threads", type=int, default=7)
args = parser.parse_args()

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.render.threads_mode = "FIXED"
scene.render.threads = args.threads
scene.cycles.samples = args.samples
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 2
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = .034
scene.cycles.adaptive_min_samples = 6
scene.cycles.seed = 973
scene.render.resolution_x = args.width
scene.render.resolution_y = args.height
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 96
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = str(args.output.resolve())
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -.3
world = bpy.data.worlds.new("House lights out")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (.04,.043,.055,1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = .08
scene.world = world


def solid(name, color, roughness, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color,1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metal
    return mat


def textile(name, color, fuzz, tint):
    mat = solid(name, color, .72)
    tree = mat.node_tree
    bsdf = tree.nodes["Principled BSDF"]
    bsdf.inputs["Sheen Weight"].default_value = fuzz
    bsdf.inputs["Sheen Roughness"].default_value = .47
    bsdf.inputs["Sheen Tint"].default_value = (*tint,1)
    bsdf.inputs["Specular IOR Level"].default_value = .26
    for layer, (scale, strength, distance) in enumerate([(126, .22, .0009), (535,.52,.00115)]):
        grain = tree.nodes.new("ShaderNodeTexNoise")
        grain.inputs["Scale"].default_value = scale
        grain.inputs["Detail"].default_value = 2.3
        grain.inputs["Roughness"].default_value = .68
        tree.links.new(tree.nodes.new("ShaderNodeTexCoord").outputs["Object"],grain.inputs["Vector"])
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = distance
        tree.links.new(grain.outputs["Fac"],bump.inputs["Height"])
        if layer == 1:
            tree.links.new(first.outputs["Normal"],bump.inputs["Normal"])
            nap = tree.nodes.new("ShaderNodeMixRGB")
            nap.inputs[1].default_value = (*(c*.16 for c in color),1)
            nap.inputs[2].default_value = (*(c*1.77 for c in color),1)
            tree.links.new(grain.outputs["Fac"], nap.inputs[0])
            # The scale of the fine pile and the scale of brushed patches differ.
            patches = tree.nodes.new("ShaderNodeMixRGB")
            patches.blend_type = "MULTIPLY"
            patches.inputs[0].default_value = .8
            patches.inputs[2].default_value = (1.98,1.98,1.98,1)
            tree.links.new(coarse.outputs["Fac"], patches.inputs[1])
            color = tree.nodes.new("ShaderNodeMixRGB")
            color.blend_type = "MULTIPLY"
            color.inputs[0].default_value = .72
            tree.links.new(nap.outputs[0],color.inputs[1])
            tree.links.new(patches.outputs[0],color.inputs[2])
            tree.links.new(color.outputs[0],bsdf.inputs["Base Color"])
        else:
            first,coarse = bump,grain
    tree.links.new(bump.outputs["Normal"],bsdf.inputs["Normal"])
    return mat


red = textile("Crimson mohair",(.36,.002,.008),.61,(.85,.105,.092))
dark = textile("Anthracite velvet",(.018,.018,.0205),.45,(.53,.53,.55))
cord = solid("Red piping",(.175,.0015,.006),.68)
stitch = solid("Mercerized thread",(.55,.045,.035),.74)
welt = solid("Charcoal piping",(.009,.009,.011),.62)
black = solid("Ebonized frames",(.009,.009,.010),.52,.13)
leather = solid("Nappa arm pads",(.013,.012,.011),.42)
floor = solid("Absorbent carpet",(.0038,.0038,.0043),.94)


def signed(x, power):
    return math.copysign(abs(x)**power,x)


def shell(name, func, n=128, m=76):
    """Closed parametric loft. The same chair meshes are instanced throughout."""
    verts, faces = [], []
    for j in range(m+1):
        lat = (j / m - .5) * (pi - .00001)
        for i in range(n):
            verts.append(func(i * 2*pi/n,lat))
        if j == 0:
            continue
        for i in range(n):
            a = (j-1)*n+i
            b = (j-1)*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(tuple(reversed(range(n))))
    faces.append(tuple(range(n*m,n*(m+1))))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    mesh.polygons.foreach_set("use_smooth",[True]*len(faces))
    return mesh


def upholstered(part):
    def surface(t, lat):
        # Rounded planform and a hand-shaped fullness profile on each face.
        r = signed(cos(lat),.48)
        u = signed(cos(t),.35)*r
        v = signed(sin(t),.35)*r
        h = signed(sin(lat),.63)
        hem = (exp(-((r-.925)/.015)**2)+.35*exp(-((r-.884)/.012)**2)) * max(h,0)
        if part == "back":
            x = .319*u*(.983+.028*v)
            z = .753 + .425*v - .024*u*u*max(v,0)**2
            y = .225+.082*v - .09*h - .067*u*u + .021*hem
            y -= max(h,0)*(.029*exp(-((v+.38)/.42)**2) + .019*exp(-((v-.73)/.31)**2))
            y -= .024*exp(-((abs(u)-.807)/.12)**2)*max(h,0)
            y += .004*max(h,0)*sin(32*v+1.7*u)*exp(-((abs(u)-.825)/.092)**2)
            return x,y,z
        x = .310*u*(1-.014*v)
        y = -.135+.285*v
        z = .436+.083*h-.017*v+.032*u*u-.019*hem
        z -= .017*max(h,0)*(1-u*u)*(1-v*v)
        return x,y,z
    return surface


def oval(name, center, dims, softness=.38):
    def f(t,a):
        r = signed(cos(a),softness)
        coords = (signed(cos(t),softness)*r, signed(sin(t),softness)*r, signed(sin(a),softness))
        return tuple(center[j]+dims[j]*coords[j]/2 for j in range(3))
    return shell(name, f, n=48, m=16)


def trim(name, profile, angle, thickness):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    path = curve.splines.new("POLY")
    path.points.add(191)
    for i,pt in enumerate(path.points):
        pt.co = (*profile(2*pi*i/192, angle),1)
    path.use_cyclic_u = True
    curve.bevel_depth = thickness
    curve.bevel_resolution = 2
    return curve


def stitches(profile):
    """Follow a curved seam at uniform physical spacing, even near corners."""
    raw = [Vector(profile(2*pi*i/2048,.656)) for i in range(2049)]
    curve = bpy.data.curves.new("Topstitch", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = .00085
    curve.bevel_resolution = 0
    cursor,nxt = .0,.0
    start = None
    for a,b in zip(raw,raw[1:]):
        length = (a-b).length
        while nxt < cursor+length:
            point = a.lerp(b,(nxt-cursor)/length)
            if start is None:
                start = point
                nxt += .0050
            else:
                segment = curve.splines.new("POLY")
                segment.points.add(1)
                segment.points[0].co = (*start,1)
                segment.points[1].co = (*point,1)
                start = None
                nxt += .0035
        cursor += length
    return curve


def place(name, data, mat, matrix):
    if not data.materials:
        data.materials.append(mat)
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.matrix_world = matrix
    obj.material_slots[0].link = "OBJECT"
    obj.material_slots[0].material = mat
    return obj


back, pad = upholstered("back"), upholstered("base")
parts = [
    ("Backrest",shell("Bent back cushion",back),dark,red),
    ("Cushion",shell("Seat cushion",pad),dark,red),
    ("Back welt",trim("Back welt",back,.36,.003),welt,cord),
    ("Cushion welt",trim("Cushion welt",pad,.36,.003),welt,cord),
    ("Seat shell",oval("Fold mechanism",(0,-.11,.358),(.622,.552,.092)),black,black),
]
arms = [
    ("Support",oval("Upright",(0,.018,.293),(.053,.235,.575),.24),black),
    ("Rail",oval("Rail",(0,-.058,.576),(.083,.636,.074),.30),black),
    ("Rest",oval("Wrapped arm pad",(0,-.061,.619),(.089,.64,.059),.48),leather)
]


def row_transform(col,row):
    radius = 11 + row*1.03
    angle = col*.738 / radius
    pos = (radius*sin(angle),radius*cos(angle)-11,row*.244)
    return Matrix.Translation(pos) @ Matrix.Rotation(-angle,4,'Z')


for profile in (back,pad):
    place("Topstitch",stitches(profile),stitch,Matrix.Identity(4))
for row in range(-3,5):
    for col in range(-6,5):
        at = row_transform(col,row)
        for name, data, normal, hero in parts:
            place(name,data,hero if (col,row)==(0,0) else normal,at)
        side = row_transform(col+.5,row)
        for name,data,mat in arms:
            place(name,data,mat,side)
    deck = oval("Tier",(0,1.03*row,.244*row-.18),(9.5,1.05,.31),.1)
    place("Floor",deck,floor,Matrix.Identity(4))


def look(obj,point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()


def light(name,kind,location,target,energy,color,size,height=0,beam=30):
    data = bpy.data.lights.new(name,kind)
    data.energy, data.color = energy,color
    if kind == 'AREA':
        data.shape='RECTANGLE'
        data.size, data.size_y = size, height
    else:
        data.shadow_soft_size = size
        data.spot_size = radians(beam)
        data.spot_blend = .80
    lamp = bpy.data.objects.new(name,data)
    scene.collection.objects.link(lamp)
    lamp.location = location
    look(lamp,target)


light("Follow spot","SPOT",(-1.19,-1.45,3.05),(.03,.13,.90),493,(1,.81,.68),.135,beam=26)
light("Backstage strip","AREA",(.52,1.85,2.91),(0,.19,.61),141,(.78,.83,1),2.35,.43)
light("House fill","AREA",(1.9,-2.05,3.9),(0,0,.55),48,(.73,.76,.9),2,2)
light("Scarlet bounce","AREA",(.62,.37,1.65),(0,0,.7),7.5,(1,.035,.012),.36,.75)
light("Velvet return","AREA",(.025,-.78,1.92),(0,0,.64),9,(1,.83,.72),1,.8)
light("Grazing light","AREA",(.27,-.86,1.40),(-.3,-.81,1.17),3.9,(1,.85,.74),1.25,.08)

camera = bpy.data.cameras.new("Auditorium")
cam = bpy.data.objects.new("Camera",camera)
scene.collection.objects.link(cam)
scene.camera = cam
center = Vector((0,-.025,.72))
az,el = radians(28),radians(36)
cam.location = center + 7.1*Vector((sin(az)*cos(el),-cos(az)*cos(el),sin(el)))
look(cam,center)
camera.lens = 70
camera.shift_x = -.20
camera.dof.use_dof = True
camera.dof.focus_distance = (cam.location-Vector((0,.08,.83))).length
camera.dof.aperture_fstop = 1.7
camera.dof.aperture_blades = 9
scene.render.use_file_extension = True
bpy.ops.render.render(write_still=True)
