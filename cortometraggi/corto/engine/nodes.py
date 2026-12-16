"""Piccolo DSL per costruire alberi di nodi shader di Blender in modo leggibile."""

from __future__ import annotations

import warnings

import bpy


def _is_socket(value) -> bool:
    return isinstance(value, bpy.types.NodeSocket)


class Nodes:
    def __init__(self, tree: bpy.types.NodeTree):
        self.tree = tree
        self.nodes = tree.nodes
        self.links = tree.links

    def clear(self):
        self.nodes.clear()
        return self

    def new(self, type_name: str, inputs: dict | None = None, **props):
        node = self.nodes.new(type_name)
        for key, value in props.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            self.set(node.inputs[key], value)
        return node

    def set(self, socket, value):
        if value is None:
            return
        if _is_socket(value):
            self.links.new(value, socket)
        else:
            if isinstance(value, (int, float)) and hasattr(socket.default_value, "__len__"):
                n = len(socket.default_value)
                value = (value,) * n if n != 4 else (value, value, value, 1.0)
            elif hasattr(socket.default_value, "__len__") and len(socket.default_value) == 4 and len(value) == 3:
                value = (*value, 1.0)
            socket.default_value = value

    def link(self, a, b):
        self.links.new(a, b)

    # --- scorciatoie -------------------------------------------------------------------
    def math(self, op: str, a, b=None, clamp: bool = False):
        n = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.set(n.inputs[0], a)
        if b is not None:
            self.set(n.inputs[1], b)
        return n.outputs[0]

    def vmath(self, op: str, a, b=None, out: int = 0):
        n = self.new("ShaderNodeVectorMath", operation=op)
        self.set(n.inputs[0], a)
        if b is not None:
            self.set(n.inputs[1], b)
        return n.outputs[out]

    def mix(self, fac, a, b, blend: str = "MIX", data_type: str = "RGBA"):
        n = self.new("ShaderNodeMix", data_type=data_type, blend_type=blend)
        idx = {"RGBA": (6, 7, 2), "FLOAT": (2, 3, 0), "VECTOR": (4, 5, 1)}[data_type]
        self.set(n.inputs[0], fac)
        self.set(n.inputs[idx[0]], a)
        self.set(n.inputs[idx[1]], b)
        return n.outputs[idx[2]]

    def ramp(self, fac, stops: list[tuple[float, tuple]], interpolation: str = "LINEAR"):
        n = self.new("ShaderNodeValToRGB")
        cr = n.color_ramp
        cr.interpolation = interpolation
        while len(cr.elements) > len(stops):
            cr.elements.remove(cr.elements[-1])
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for el, (pos, col) in zip(cr.elements, stops):
            el.position = pos
            el.color = (*col, 1.0) if len(col) == 3 else col
        self.set(n.inputs[0], fac)
        return n.outputs[0]

    def noise(self, vector=None, scale=5.0, detail=4.0, roughness=0.5, dims="3D", w=None, distortion=0.0):
        n = self.new("ShaderNodeTexNoise", noise_dimensions=dims)
        self.set(n.inputs["Vector"], vector)
        self.set(n.inputs["Scale"], scale)
        self.set(n.inputs["Detail"], detail)
        self.set(n.inputs["Roughness"], roughness)
        self.set(n.inputs["Distortion"], distortion)
        if w is not None:
            self.set(n.inputs["W"], w)
        return n

    def voronoi(self, vector=None, scale=5.0, feature="F1", randomness=1.0):
        n = self.new("ShaderNodeTexVoronoi", feature=feature)
        self.set(n.inputs["Vector"], vector)
        self.set(n.inputs["Scale"], scale)
        self.set(n.inputs["Randomness"], randomness)
        return n

    def texcoord(self):
        return self.new("ShaderNodeTexCoord")

    def geometry(self):
        return self.new("ShaderNodeNewGeometry")

    def bump(self, height, strength=0.3, distance=0.1, normal=None):
        n = self.new("ShaderNodeBump")
        self.set(n.inputs["Height"], height)
        self.set(n.inputs["Strength"], strength)
        self.set(n.inputs["Distance"], distance)
        if normal is not None:
            self.set(n.inputs["Normal"], normal)
        return n.outputs["Normal"]

    def separate(self, vector):
        n = self.new("ShaderNodeSeparateXYZ")
        self.set(n.inputs[0], vector)
        return n.outputs

    def combine(self, x=0.0, y=0.0, z=0.0):
        n = self.new("ShaderNodeCombineXYZ")
        self.set(n.inputs[0], x)
        self.set(n.inputs[1], y)
        self.set(n.inputs[2], z)
        return n.outputs[0]


def material_nodes(mat: bpy.types.Material) -> Nodes:
    if mat.node_tree is None:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)
            mat.use_nodes = True
    return Nodes(mat.node_tree).clear()


def world_nodes(world: bpy.types.World) -> Nodes:
    if world.node_tree is None:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", DeprecationWarning)
            world.use_nodes = True
    return Nodes(world.node_tree).clear()
