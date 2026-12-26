import type { Mistakes } from '../models.ts';

const FILES = 'packages/core/src/server/files.ts';
const UPLOAD = 'tests/model/upload.tla.ts';
const EDGE = 'packages/core/src/server/edge.ts';

export default {
  mistakes: [
    // The end that was asked for is not held inside the file.
    { model: 'range.proof.ts', file: FILES, right: 'Math.min(Number(asked[2]), size - 1) : size - 1;', wrong: 'Number(asked[2]) : size - 1;', finds: 'ServedInside' },
    // One byte short is asked of R2.
    { model: 'range.proof.ts', file: EDGE, right: 'length: part[1] - part[0] + 1 } }', wrong: 'length: part[1] - part[0] } }', finds: 'LengthsAgree' },
    // A suffix longer than the file starts before it.
    { model: 'range.proof.ts', file: FILES, right: 'asked ? Math.max(0, size - Number(asked[2])) : 0;', wrong: 'asked ? size - Number(asked[2]) : 0;', finds: 'SuffixIsTheLast' },
    // The model of uploads: what it would be without each part of what was mended.
    { model: 'upload.tla.ts', file: UPLOAD, right: 'const DROPS_QUEUE = true;', wrong: 'const DROPS_QUEUE = false;', finds: 'everyRowHasItsFile' },
    { model: 'upload.tla.ts', file: UPLOAD, right: 'const FIND_WAITS = true;', wrong: 'const FIND_WAITS = false;', finds: 'everyRowHasItsFile' },
    { model: 'upload.tla.ts', file: UPLOAD, right: 'const SWEEPS = true;', wrong: 'const SWEEPS = false;', finds: 'noTemporaryIsLeftForGood' },
    // The sweep takes what may still be in use.
    { model: 'upload.tla.ts', file: UPLOAD, right: 'const BOUND = 3;', wrong: 'const BOUND = 2;', finds: 'nothingInUseIsSwept' },

    // The code itself.
    { model: 'upload.tear.ts', file: FILES, right: '    await this.dropping;\n    // The list can be older', wrong: '    // The list can be older', finds: 'every-row-has-its-file' },
    { model: 'upload.tear.ts', file: EDGE, right: 'if (old.length) await this.r2.delete(old);', wrong: '', finds: 'nothing-is-left-over' },
  ],
} satisfies Mistakes;
