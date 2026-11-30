// A round profile picture that is itself the upload button.
import { smallPhoto } from '../photo.js';
import { ErrorText, useAction } from './ui.jsx';

// "src" is the picture to show ('' for none). "onChange" receives the new small picture.
export default function PhotoPicker({ src, onChange, onRemove, onBusy }) {
  const action = useAction();

  function choose(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    action.run(async () => {
      onBusy?.(true);
      try {
        onChange(await smallPhoto(file));
      } finally {
        onBusy?.(false);
        input.value = ''; // lets the same file be chosen again
      }
    });
  }

  return (
    <div className="photo-picker">
      {/* The whole circle is the button: the real file box is hidden inside it */}
      <label className="photo-button">
        <input className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} />
        {src ? (
          <img className="avatar large" src={src} alt="Profile picture" />
        ) : (
          <span className="avatar large" aria-hidden="true">
            +
          </span>
        )}
        <span>
          {src ? 'Change photo' : 'Profile image'} <span className="optional">(optional)</span>
        </span>
      </label>
      {src && (
        <button type="button" className="text-button" onClick={onRemove}>
          Remove photo
        </button>
      )}
      <ErrorText>{action.error}</ErrorText>
    </div>
  );
}
