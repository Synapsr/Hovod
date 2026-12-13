/* hls.js ships its light build (no alternate audio, HLS subtitles, DRM or CMCD,
   none of which Hovod's muxed renditions use) without its own type file:
   it has the same API as the full build. */
declare module 'hls.js/light' {
  export * from 'hls.js';
  export { default } from 'hls.js';
}
