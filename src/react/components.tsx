import type { CSSProperties, ReactNode } from 'react';

type BoxProps = {
  style?: CSSProperties;
  children?: ReactNode;
};

export function Box({ style, children }: BoxProps) {
  return <div style={{ display: 'flex', ...style }}>{children}</div>;
}

export function Text({ style, children }: BoxProps) {
  const textStyle: CSSProperties = {
    display: 'flex',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    ...style,
  };

  return <div style={textStyle}>{children}</div>;
}
