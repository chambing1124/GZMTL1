/**
 * 画质档位检测：核显 / 软件渲染直接给 'low'，其余 'medium'。
 * Engine 与 Store 的默认值都必须走这里，否则 store 的默认值会把检测结果覆盖掉。
 */
export type Quality = 'low' | 'medium' | 'high';

export function detectQuality(): Quality {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') as WebGLRenderingContext | null;
    if (!gl) return 'low';
    const d = gl.getExtension('WEBGL_debug_renderer_info');
    const s = d ? String(gl.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER) ?? '');
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /Intel|UHD|Iris|Radeon\(TM\)|Mali|Adreno|PowerVR|SwiftShader|Software/i.test(s) ? 'low' : 'medium';
  } catch {
    return 'medium';
  }
}
