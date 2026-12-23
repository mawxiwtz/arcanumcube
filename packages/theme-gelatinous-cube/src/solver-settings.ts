export const solverStep = 1 / 120;
export const solverRelaxation = 0.38;
export const recoveryForce = (recovery: number) => 120 + recovery * 460;
export const velocityDamping = (damping: number) => (1 - damping * 0.57) / solverStep;
