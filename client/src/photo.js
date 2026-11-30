// Shrinks a chosen picture to a small square before it is uploaded.
const SIZE = 320;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export async function smallPhoto(file) {
  if (!TYPES.includes(file.type)) throw new Error('Please choose a JPG, PNG or WebP picture.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Please choose a picture smaller than 8 MB.');

  let image;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('That picture could not be opened. Please try another one.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  // White behind see-through pictures.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, SIZE, SIZE);
  // Cut out the middle square, then scale it down.
  const side = Math.min(image.width, image.height);
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  // Redrawing also removes hidden details such as the location where it was taken.
  return canvas.toDataURL('image/jpeg', 0.82);
}
