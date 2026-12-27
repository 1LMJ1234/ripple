'use strict';
// [default width, default height, minimum width, minimum height] in DIPs.
// Keep the renderer's minimum readable layout in sync with native resizing.
const MiniPlayerSizes = {
  bar: [368,158,300,148],
  pill: [306,118,252,108],
  cover: [398,186,324,150],
  record: [370,186,314,154],
  focus: [320,158,244,148]
};
if (typeof module !== 'undefined') module.exports = MiniPlayerSizes;
