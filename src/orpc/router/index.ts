import { adminRouter } from './admin';
import { activityRouter } from './activity';
import { customerRouter } from './customer';
import { financeRouter } from './finance';
import { posRouter } from './pos';
import { settingsRouter } from './settings';

export default {
	activity: activityRouter,
	admin: adminRouter,
	customer: customerRouter,
	finance: financeRouter,
	pos: posRouter,
	settings: settingsRouter,
};
