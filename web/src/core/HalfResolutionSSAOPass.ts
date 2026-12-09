import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';

/** Composer calls setSize after every DPR/viewport change; keep all AO targets at half size. */
export class HalfResolutionSSAOPass extends SSAOPass {
  override setSize(width: number, height: number) {
    super.setSize(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)));
  }
}
