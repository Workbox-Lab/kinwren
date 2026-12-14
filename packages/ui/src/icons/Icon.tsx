import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';
import { ICON_ELEMENTS, type IconElement, type IconName } from './elements';

/**
 * One outline icon on a 24 x 24 grid with a 2 dp round stroke. Decorative by default: hidden from
 * TalkBack and screen readers, because the words next to an icon carry the meaning. An icon that
 * stands alone (a close button) is not an Icon: put it inside a Touchable that has a label.
 */
export function Icon(props: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  const size = props.size ?? 24;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={props.color}
      strokeWidth={props.strokeWidth ?? 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      data-icon={props.name}
    >
      {ICON_ELEMENTS[props.name].map((el, i) => draw(el, i))}
    </Svg>
  );
}

function draw(el: IconElement, key: number) {
  switch (el.t) {
    case 'path':
      return <Path key={key} d={el.d} />;
    case 'circle':
      return <Circle key={key} cx={el.cx} cy={el.cy} r={el.r} />;
    case 'rect':
      return <Rect key={key} x={el.x} y={el.y} width={el.width} height={el.height} rx={el.rx} />;
    case 'line':
      return <Line key={key} x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} />;
    case 'polyline':
      return <Polyline key={key} points={el.points} />;
  }
}
