import { version } from '@@/package.json';

const documentationVersion = version.split('.').slice(0, 2).join('.');

export const documentationUrl = `https://github.com/bieskholodov/AmneziaWG-Easy/v${documentationVersion}/`;
