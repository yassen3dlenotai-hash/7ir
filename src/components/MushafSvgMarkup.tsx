import {memo, type CSSProperties} from 'react';

interface Props {
  svgHtml: string;
  className?: string;
  style?: CSSProperties;
}

export const MushafSvgMarkup = memo(function MushafSvgMarkup({
  svgHtml,
  className = 'w-full h-full',
  style,
}: Props) {
  return (
    <div
      style={style}
      className={className}
      dangerouslySetInnerHTML={{__html: svgHtml}}
    />
  );
});
