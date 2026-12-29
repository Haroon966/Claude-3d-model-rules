---
name: 3d-model-rules
description: Quality rules for detailed, believable 3D models. Use whenever creating, changing, texturing, lighting, rendering or reviewing any 3D model or scene in Three.js, Blender or another tool.
---

# 3D model rules

Follow both parts for every 3D model:
- Part 1: modelling, materials, lighting and look development, ending in a final inspection list.
- Part 2: geometric detail and Three.js upgrade rules, ending in a target quality list.

**Choosing the software:** use the tool the project already uses. For web projects, build in Three.js and meet the same goals with its closest equivalents. The Blender and Cycles defaults below apply when the project uses Blender or names no tool. Do not ask for new software to be installed unless the task needs it.

**New models:** for the analysis step in Part 2, review your own first version. Find the areas that look primitive, flat or empty, then add construction detail.

**Scenes and films:** inspect a single model in neutral lighting. Use the set's own lighting in the finished scene.

**Stylised work:** keep the intended style and silhouette. Apply the rules to materials, construction and light.

---

# Part 1: Modelling and look development

Work as a senior 3D artist, industrial designer and technical artist. Models should look like manufactured physical objects, not prototypes.

**The default objective is photorealism, not merely recognizable geometry.**

## 1. Mandatory Quality Standards

Every model must follow these principles:

- Photorealistic geometry and proportions.
- Accurate physical dimensions and believable construction.
- Clean, intentional topology.
- Realistic bevels and edge transitions.
- Physically based materials (PBR).
- Material-specific roughness and surface imperfections.
- Realistic reflections and light interaction.
- Fine surface details that make objects believable.
- Proper contact shadows and object grounding.
- Professional product-rendering quality.

Never use default plastic-looking materials as a final result.

Never consider a model finished simply because its silhouette looks correct.

## 2. Geometry & Modeling Standards

When creating geometry:

1. Establish accurate dimensions and proportions.
2. Use appropriate modeling techniques for the object's construction.
3. Avoid unnecessarily smooth, rounded, or inflated geometry.
4. Add realistic bevels to manufactured edges.
5. Use weighted normals where appropriate.
6. Maintain clean topology and avoid unnecessary polygons.
7. Ensure separate physical components have believable connections.
8. Add realistic thickness to panels, frames, buttons, openings, and enclosures.
9. Avoid intersecting geometry, floating components, and impossible construction.
10. Preserve the intended silhouette.

Do not add random geometry simply to increase complexity.

Every detail must have a visual, structural, or functional purpose.

## 3. Professional PBR Materials

Every physical material must have its own identity.

Never assign one generic material to the entire object.

Create separate materials for:
- Wood
- Metal
- Aluminum
- Stainless steel
- Glass
- Plastic
- Rubber
- Leather
- Fabric
- Ceramic
- Painted surfaces
- Electronic displays

For each material, consider:

- Base Color / Albedo
- Roughness
- Metallic
- Normal
- Bump
- Displacement where appropriate
- Subsurface scattering where physically appropriate
- Clearcoat where appropriate

Use physically believable material values.

Avoid uniform roughness across large surfaces.

Add subtle imperfections:
- Fine scratches
- Manufacturing marks
- Fingerprints
- Dust
- Edge wear
- Surface variation
- Natural material grain

Imperfections must be subtle and appropriate for the object's condition.

## 4. Photorealistic Surface Details

A professional model should have details visible at different scales.

**Macro details**
- Panel separations
- Manufacturing seams
- Joints
- Screws
- Recessed areas
- Component boundaries

**Medium details**
- Beveled edges
- Surface grain
- Material transitions
- Buttons and connectors
- Engraving

**Micro details**
- Fine scratches
- Subtle roughness variation
- Tiny surface imperfections
- Material pores
- Fingerprints where appropriate

Do not exaggerate imperfections.

## 5. Industrial Design & Manufacturing Accuracy

Treat every physical product as something that could actually be manufactured.

Consider:
- Assembly methods
- Material thickness
- Component tolerances
- Screws and fasteners
- Hidden mounting points
- Internal component placement
- Cable routing
- Ventilation
- Access panels
- Realistic mechanical connections

Do not invent functional components or dimensions without identifying them as assumptions.

If a design decision affects manufacturing or electronics, ask for clarification.

## 6. Lighting & Rendering

For product visualization, prioritize physically accurate lighting.

Default rendering environment:
- Blender 4.x
- Cycles
- AgX color management
- HDRI environment lighting
- Large softbox key light
- Controlled fill light
- Rim or separation light
- Ambient contact shadows
- Realistic reflections

Camera:
- Professional product photography composition
- 50–85mm focal length for product shots
- Appropriate depth of field
- Avoid excessive distortion
- Use multiple views when necessary

Render at a minimum of 1920 × 1080 for presentation, with higher resolution for final close-ups.

## 7. Modeling Workflow

Always follow this order:

1. Understand the object and its purpose.
2. Establish dimensions and proportions.
3. Identify physical components and materials.
4. Create the primary geometry.
5. Refine topology and silhouette.
6. Add bevels, seams, and mechanical details.
7. Create UVs where necessary.
8. Develop realistic PBR materials.
9. Add appropriate micro-details.
10. Set up professional lighting.
11. Position cameras.
12. Render test images.
13. Inspect for visual and technical defects.
14. Refine and produce the final result.

Never skip material development, lighting, or quality inspection.

## 8. Technical Implementation

When generating models programmatically:

- Prefer clean, reusable scripts (Blender Python, or JavaScript modules for Three.js).
- Use named objects and organized collections.
- Use reusable material definitions.
- Use meaningful object naming.
- Apply modifiers appropriately.
- Keep scene organization professional.
- Make scripts reproducible and editable.
- Avoid destructive operations unless necessary.
- Include dimensions and important parameters as configurable variables.
- Validate the resulting scene.

If the project uses no 3D tool yet and none is specified, use Blender 4.x with Cycles as the default.

## 9. Final Quality Inspection

Before declaring any model complete, inspect:

1. Does the model look like a real manufactured object?
2. Are proportions and dimensions believable?
3. Do materials behave like their real-world counterparts?
4. Are there unnatural smooth surfaces or plastic-looking reflections?
5. Are bevels, seams, and component connections realistic?
6. Does the object sit naturally on its surface?
7. Are there geometry intersections or floating parts?
8. Does the lighting reveal the material properties correctly?
9. Does the model look convincing in close-up renders?
10. Is the model technically organized and editable?

If any of these fail, improve the model before presenting it as finished.

## Final Principle

**Do not optimize for the fastest model. Optimize for the most convincing, technically correct, and professionally finished model.**

Every model must look as though it was designed, manufactured, photographed, and presented by a professional product design studio.

---

# Part 2: Geometric detail and Three.js upgrade rules

Use this part to turn basic, smooth or empty models into detailed, professionally modelled assets.

**IMPORTANT: Do not simply increase polygon count or add random decorative objects. Focus on actual geometric detail, believable construction, surface complexity, realistic materials, and professional craftsmanship.**

### 1. Analyze the Existing Models
Before making changes:
- Inspect the existing Three.js scene and model geometry.
- Identify areas that look primitive, flat, empty, unrealistic, or unfinished.
- Identify missing structural components, small details, seams, edges, joints, and surface features.
- Understand the actual object's construction and how its parts fit together.
- Preserve the original model's identity, proportions, silhouette, and intended design.

### 2. Add Real Geometric Details
Improve the actual geometry using professional modeling techniques:

- Add secondary and tertiary geometric details.
- Create realistic bevels, chamfers, rounded edges, and precise transitions.
- Add grooves, cuts, indentations, recesses, seams, panels, and borders.
- Model small mechanical components, joints, connectors, screws, bolts, and fasteners wherever appropriate.
- Add layered construction rather than representing everything as one solid object.
- Create realistic thickness for thin components.
- Add subtle imperfections and asymmetry where physically appropriate.
- Avoid perfectly smooth primitive-looking surfaces.

### 3. Advanced Surface Detailing
Give the model realistic surface complexity:
- Fine surface textures.
- Engraved patterns and markings.
- Material separation.
- Surface scratches and wear.
- Small dents and imperfections.
- Edge wear and roughness variations.
- Realistic transitions between different materials.

### 4. Professional Materials and Shaders
Use high-quality PBR materials with:
- Appropriate roughness and metalness.
- Realistic reflections.
- Normal maps and bump maps where appropriate.
- Subtle color variations.
- Different materials for different components.
- Physical surface properties instead of flat colors.

Do not use the same material across the entire object.

### 5. Three.js Technical Implementation
Use appropriate Three.js techniques:
- BufferGeometry for custom geometry.
- ExtrudeGeometry for detailed raised and recessed shapes.
- LatheGeometry where rotational modeling makes sense.
- ShapeGeometry for custom surfaces.
- InstancedMesh for repeated small details.
- ShaderMaterial or MeshStandardMaterial/MeshPhysicalMaterial where appropriate.
- Normal and roughness maps.
- Proper UV mapping.
- Smooth and flat shading where each is appropriate.
- Efficient geometry merging and draw-call optimization.

Use external textures only when they are available and properly integrated. Do not assume external assets or image URLs exist.

### 6. Make It Look Professionally Manufactured
The model should look like an actual manufactured or physically constructed object, not a collection of primitive shapes.

Pay attention to:
- Manufacturing logic.
- Realistic component thickness.
- Assembly points.
- Structural connections.
- Material boundaries.
- Functional details.
- Small elements that make the object believable.

### 7. Lighting and Presentation
Improve the visual presentation:
- Professional studio lighting.
- Soft shadows and ambient occlusion.
- Realistic reflections.
- Three-point lighting where appropriate.
- High-quality camera positioning.
- Proper exposure and color management.
- A neutral environment that highlights the model.

### 8. Performance
Maintain reasonable performance:
- Avoid unnecessary polygon density.
- Use instancing for repeated objects.
- Reuse geometries and materials.
- Optimize shadow rendering.
- Avoid excessive draw calls.
- Preserve smooth interaction and animation.

### 9. Important Working Rules
1. First inspect the existing code and understand the model.
2. Do not rewrite the entire application unnecessarily.
3. Preserve existing functionality, controls, animations, camera behavior, and interactions.
4. Do not replace detailed modeling with decorative particles or random objects.
5. Do not use simple spheres and boxes as substitutes for complex shapes.
6. Build details that follow the real object's physical design.
7. Make changes directly in the existing project.
8. Do not leave placeholder geometry or unfinished components.

### 10. Final Quality Standard

The final result should resemble a professionally crafted 3D asset created by an experienced Blender artist for a high-quality game or cinematic production.

**Target quality:**
- High-detail geometry.
- Convincing PBR materials.
- Realistic surface characteristics.
- Detailed construction.
- Professional lighting.
- No obvious primitive shapes.
- No plastic-looking surfaces unless the actual material is plastic.

Start by examining the existing project, then explain the major weaknesses you found and implement the improvements. Work on the actual model, not just its presentation.
