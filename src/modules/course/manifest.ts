import type { ModuleManifest } from '../types';

/** What the host needs to list this module. The module itself is `./index.tsx`. No lesson text lives in this repo. */
export const courseManifest: ModuleManifest = {
  id: 'course',
  name: 'Course',
  hint: 'Short lessons, then recall',
  route: 'course',
  collections: ['users/{uid}/course', 'users/{uid}/courseProgress', 'users/{uid}/courseAnswers'],
};
