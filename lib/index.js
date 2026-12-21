// Single entry point: n8n's Code-node allow-list matches whole module names,
// so Code nodes use require('variance-lib') instead of subpaths.
module.exports = {
  ...require('./config'),
  ...require('./parse'),
  ...require('./validate'),
  ...require('./compare'),
  ...require('./runlog'),
  ...require('./ai'),
  ...require('./report'),
};
