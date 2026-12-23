// Said apart from the drive, which needs a disk and other programs: at the edge
// there is neither, and the doors are the same.

import type { DriveInput, DriveTrouble } from './drive.ts';

export class DriveRefusal extends Error {
  constructor(readonly trouble: DriveTrouble, readonly field?: keyof DriveInput) { super(`The drive will not do: ${field ?? trouble}`); }
}
