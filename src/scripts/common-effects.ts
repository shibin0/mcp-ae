/**
 * Common After Effects effect match names and property paths.
 * Use these with ae_apply_effect and ae_set_layer_property tools.
 */

export const EFFECTS = {
  // Blur & Sharpen
  GAUSSIAN_BLUR: "ADBE Gaussian Blur 2",
  MOTION_BLUR: "ADBE Motion Blur",
  CAMERA_LENS_BLUR: "ADBE Camera Lens Blur",
  UNSHARP_MASK: "ADBE Unsharp Mask",

  // Color Correction
  BRIGHTNESS_CONTRAST: "ADBE Brightness & Contrast 2",
  HUE_SATURATION: "ADBE HUE SATURATION",
  CURVES: "ADBE CurvesCustom",
  LEVELS: "ADBE Levels2",
  COLOR_BALANCE: "ADBE Color Balance (HLS)",
  TINT: "ADBE Tint",
  TRITONE: "ADBE Tri-tone",
  VIBRANCE: "ADBE Vibrance",

  // Generate
  FILL: "ADBE Fill",
  STROKE: "ADBE Stroke",
  GRADIENT_RAMP: "ADBE Ramp",
  GRID: "ADBE Grid",
  CHECKERBOARD: "ADBE Checkerboard",
  CIRCLE: "ADBE Ellipse",

  // Stylize
  GLOW: "ADBE Glo2",
  DROP_SHADOW: "ADBE Drop Shadow",
  INNER_SHADOW: "ADBE Inner Shadow",
  BEVEL_EMBOSS: "ADBE Bevel Alpha",
  MOSAIC: "ADBE Mosaic",
  POSTERIZE: "ADBE Posterize",
  ROUGHEN_EDGES: "ADBE Roughen Edges",

  // Transition
  CARD_WIPE: "ADBE Card Wipe",
  GRADIENT_WIPE: "ADBE Gradient Wipe",
  LINEAR_WIPE: "ADBE Linear Wipe",
  RADIAL_WIPE: "ADBE Radial Wipe",
  VENETIAN_BLINDS: "ADBE Venetian Blinds",

  // Distort
  WARP: "ADBE Warp",
  WAVE_WARP: "ADBE Wave Warp",
  MESH_WARP: "ADBE Mesh Warp",
  BEZIER_WARP: "ADBE Bezier Warp",
  RIPPLE: "ADBE Ripple",
  TWIRL: "ADBE Twirl",
  BULGE: "ADBE Bulge",

  // Noise & Grain
  ADD_GRAIN: "ADBE Add Grain",
  FRACTAL_NOISE: "ADBE Fractal Noise",
  TURBULENT_NOISE: "ADBE Turbulent Noise",

  // Text
  NUMBERS: "ADBE Numbers2",
  TIMECODE: "ADBE Timecode",

  // Channel
  INVERT: "ADBE Invert",
  SET_CHANNELS: "ADBE Set Channels",
  SET_MATTE: "ADBE Set Matte",

  // Keying
  KEYLIGHT: "ADBE Keylight",
  COLOR_RANGE: "ADBE Color Range",
  LINEAR_COLOR_KEY: "ADBE Linear Color Key",
} as const;

export type EffectName = keyof typeof EFFECTS;

/**
 * Common layer transform property paths for use with ae_set_layer_property.
 */
export const TRANSFORM_PROPS = {
  POSITION: "Transform.Position",
  SCALE: "Transform.Scale",
  ROTATION: "Transform.Rotation",
  OPACITY: "Transform.Opacity",
  ANCHOR_POINT: "Transform.Anchor Point",
  X_ROTATION: "Transform.X Rotation",
  Y_ROTATION: "Transform.Y Rotation",
  Z_ROTATION: "Transform.Z Rotation",
} as const;

/**
 * Common blend modes for use with layer.blendingMode
 */
export const BLEND_MODES = {
  NORMAL: "BlendingMode.NORMAL",
  ADD: "BlendingMode.ADD",
  MULTIPLY: "BlendingMode.MULTIPLY",
  SCREEN: "BlendingMode.SCREEN",
  OVERLAY: "BlendingMode.OVERLAY",
  SOFT_LIGHT: "BlendingMode.SOFT_LIGHT",
  HARD_LIGHT: "BlendingMode.HARD_LIGHT",
  DARKEN: "BlendingMode.DARKEN",
  LIGHTEN: "BlendingMode.LIGHTEN",
  DIFFERENCE: "BlendingMode.DIFFERENCE",
} as const;

/**
 * Preset ExtendScript snippets for common tasks.
 */
export const SCRIPT_SNIPPETS = {
  /** List all effect match names available in AE */
  LIST_EFFECTS: `
    var effects = app.effects;
    var names = [];
    for (var i = 0; i < effects.length; i++) {
      names.push(effects[i].matchName + " | " + effects[i].displayName);
    }
    return names.join("\\n");
  `,

  /** Get current time of the active composition */
  GET_CURRENT_TIME: `
    return app.project.activeItem ? app.project.activeItem.time : "No active comp";
  `,

  /** Select all layers in the active composition */
  SELECT_ALL_LAYERS: `
    var comp = app.project.activeItem;
    if (comp instanceof CompItem) {
      for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = true;
      return "Selected " + comp.numLayers + " layers";
    }
    return "No active composition";
  `,

  /** Deselect all items */
  DESELECT_ALL: `
    app.project.deselectAll();
    return "Deselected all";
  `,

  /** Get AE version info */
  AE_VERSION: `
    return app.version;
  `,
} as const;
