import React, { useState } from 'react';
import type { NavigationBallAppearance } from '../../utils/navigationBallAppearance';
import './NavigationBall.css';

function needsDarkRing(color: string) {
  const [r, g, b] = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16));
  return r * 299 + g * 587 + b * 114 > 150000;
}

export default function NavigationBallFace({ color, image }: NavigationBallAppearance) {
  const [failed, setFailed] = useState<string>();
  return <span className="navigation-ball-face" aria-hidden="true"
    style={{ backgroundColor: color || '#23262b', color: color && needsDarkRing(color) ? '#23262b' : '#fff' }}>
    {image && failed !== image
      ? <img src={image} alt="" draggable={false} onError={() => setFailed(image)} />
      : <span />}
  </span>;
}
