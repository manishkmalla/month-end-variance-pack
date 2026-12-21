// Single place for thresholds and validation settings.
module.exports = {
  PCT_THRESHOLD: 0.10, // flag if |variance| >= 10% of |previous net|
  ABS_THRESHOLD: 5000, // ...and |variance| >= $5,000
  BALANCE_TOLERANCE: 0.01, // debits must equal credits within this
  REQUIRED_COLUMNS: ['account_code', 'account_name', 'debit', 'credit'],
};
