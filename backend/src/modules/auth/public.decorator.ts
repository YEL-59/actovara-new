import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Every route needs a session unless it is marked public (docs/14: deny by default). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
