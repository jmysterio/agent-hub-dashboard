import 'react';

/** Lets components pass a colour to CSS as `style={{ '--c': … }}`. */
declare module 'react' {
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
