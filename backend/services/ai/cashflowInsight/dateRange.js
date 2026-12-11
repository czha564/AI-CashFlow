const dayjs = require('dayjs');
const isoWeek = require('dayjs/plugin/isoWeek');
dayjs.extend(isoWeek);

function getDateRange(timeframe) {
  const now = dayjs();
  if (timeframe === 'week') {
    return {
      start: now.startOf('isoWeek'),
      end: now.endOf('isoWeek'),
      label: 'Week'
    };
  }
  if (timeframe === 'month') {
    return {
      start: now.startOf('month'),
      end: now.endOf('month'),
      label: 'Month'
    };
  }
  if (timeframe === 'year') {
    return {
      start: now.startOf('year'),
      end: now.endOf('year'),
      label: 'Year'
    };
  }
  throw new Error('Invalid timeframe');
}

module.exports = {
  getDateRange
};

