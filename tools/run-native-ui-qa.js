'use strict';

// Preserve the native acceptance command, 1920-wide preset and report name.
// Both source and release now exercise the same current controls.
if (!process.argv[2] || !process.argv[3]) throw Error('Usage: node tools/run-native-ui-qa.js EXE OUTPUT [common|small|wide|dpi2]');
process.argv[4] ||= 'common';
process.argv[5] = 'native-ui';
process.argv.length = 6;
require('./run-next-stage-qa.js');
