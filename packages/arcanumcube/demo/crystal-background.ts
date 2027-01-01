// The refraction pass can sample the scene background, which stays fixed during camera and cube motion.
export function createCrystalBackground(canvas: HTMLCanvasElement) {
    const background = canvas.ownerDocument.createElement('canvas');
    const { width, height } = canvas;
    background.width = width;
    background.height = height;
    const context = background.getContext('2d')!;
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    const title = 'Arcanum Cube';
    context.font = 'bold 100px sans-serif';
    const fontSize = Math.min((width * 90) / context.measureText(title).width, height * 0.25);
    context.font = `bold ${fontSize}px sans-serif`;
    context.textAlign = 'center';
    context.fillStyle = '#fff';
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText(title);
    context.fillText(title, width / 2, (height + actualBoundingBoxAscent - actualBoundingBoxDescent) / 2);
    return background;
}
