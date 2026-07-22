import { affiliateHandlers } from './affiliate';
import { worksHandlers } from './works';
import { authHandlers } from './auth';
import { assetHandlers } from './assets';
import { contentHandlers } from './content';
import { creditsHandlers } from './credits';
import { devHandlers } from './dev';
import { modelsHandlers } from './models';
import { paymentHandlers } from './payments';
import { taskHandlers } from './tasks';

export const handlers = [
  ...authHandlers,
  ...creditsHandlers,
  ...affiliateHandlers,
  ...modelsHandlers,
  ...taskHandlers,
  ...assetHandlers,
  ...paymentHandlers,
  ...contentHandlers,
  ...worksHandlers,
  ...devHandlers,
];
