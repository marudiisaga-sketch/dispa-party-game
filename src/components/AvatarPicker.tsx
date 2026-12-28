import { AVATAR_OPTIONS, COLOR_OPTIONS } from '../../shared/types';

interface AvatarPickerProps {
  avatar: string;
  color: string;
  onChangeAvatar: (avatar: string) => void;
  onChangeColor: (color: string) => void;
}

export function AvatarPicker({
  avatar,
  color,
  onChangeAvatar,
  onChangeColor,
}: AvatarPickerProps) {
  return (
    <div className="col-gap">
      <div>
        <span className="field-label">アイコンをえらぶ</span>
        <div className="avatar-grid">
          {AVATAR_OPTIONS.map((item) => (
            <button
              key={item}
              type="button"
              className={`avatar-option ${avatar === item ? 'selected' : ''}`}
              onClick={() => onChangeAvatar(item)}
              aria-label={`アバター ${item}`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="field-label">テーマカラー</span>
        <div className="color-row">
          {COLOR_OPTIONS.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`color-dot ${color === hex ? 'selected' : ''}`}
              style={{ backgroundColor: hex }}
              onClick={() => onChangeColor(hex)}
              aria-label={`カラー ${hex}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
