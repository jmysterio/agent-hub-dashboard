import appIcon from '../../src-tauri/icons/128x128.png';

/** The Classic look's name with the app's own icon beside it. Atmosphere has an Earth in the same place. */
export function Wordmark() {
  return <h1 className="wordmark"><img className="logo" src={appIcon} alt="" />NEON<b>//</b>OPS</h1>;
}
