const User = require('../models/User');
const FilterMaster = require('../models/FilterMaster');
const { Op, fn, col, where } = require('sequelize');
const Mutex = require('async-mutex').Mutex;

const syncMutex = new Mutex();

async function runBlockShareSync() {

  if (syncMutex.isLocked()) return;
  const release = await syncMutex.acquire();

  const BATCH = 15000;
  let lastId = '';
  let processed = 0;

  try {
    console.log('🔐 BLOCK SHARE SYNC STARTED');

    const total = await User.count();
    const filters = await FilterMaster.findAll({ where: { status: 0 }, raw: true });

    // 🔵 NO FILTERS
    if (!filters.length) {
      while (true) {
        const rows = await User.findAll({
          attributes: ['_id'],
          where: { _id: { [Op.gt]: lastId } },
          order: [['_id', 'ASC']],
          limit: BATCH,
          raw: true
        });
        if (!rows.length) break;

        const ids = rows.map(r => r._id);
        await User.update({ is_share: 1 }, { where: { _id: ids } });

        processed += ids.length;
        lastId = ids[ids.length - 1];
        process.stdout.write(`\r⏳ ${((processed / total) * 100).toFixed(2)}%`);
      }
      console.log('\n✅ DONE (NO FILTERS)');
      return;
    }

    // 🔴 FILTER MAP
    const map = { DEPARTMENT: [], JOBFUNCTION: [], FIRM_NAME: [] };
    filters.forEach(f => map[f.category].push(f.value.trim().toUpperCase()));

    const orConditions = [];
    if (map.DEPARTMENT.length)
      orConditions.push(where(fn('upper', fn('trim', col('DEPARTMENT'))), { [Op.in]: map.DEPARTMENT }));
    if (map.JOBFUNCTION.length)
      orConditions.push(where(fn('upper', fn('trim', col('JOBFUNCTION'))), { [Op.in]: map.JOBFUNCTION }));
    if (map.FIRM_NAME.length)
      orConditions.push(where(fn('upper', fn('trim', col('FIRM_NAME'))), { [Op.in]: map.FIRM_NAME }));

    const BLOCK_COND = { [Op.or]: orConditions };

    // 🔴 BLOCK
    while (true) {
      const rows = await User.findAll({
        attributes: ['_id'],
        where: { _id: { [Op.gt]: lastId }, ...BLOCK_COND },
        order: [['_id', 'ASC']],
        limit: BATCH,
        raw: true
      });
      if (!rows.length) break;

      const ids = rows.map(r => r._id);
      await User.update({ is_share: 0 }, { where: { _id: ids } });

      processed += ids.length;
      lastId = ids[ids.length - 1];
      process.stdout.write(`\r⏳ ${((processed / total) * 100).toFixed(2)}%`);
    }

    // 🔵 UNBLOCK
    lastId = '';
    while (true) {
      const rows = await User.findAll({
        attributes: ['_id'],
        where: { _id: { [Op.gt]: lastId }, [Op.not]: BLOCK_COND },
        order: [['_id', 'ASC']],
        limit: BATCH,
        raw: true
      });
      if (!rows.length) break;

      const ids = rows.map(r => r._id);
      await User.update({ is_share: 1 }, { where: { _id: ids } });

      processed += ids.length;
      lastId = ids[ids.length - 1];
      process.stdout.write(`\r⏳ ${((processed / total) * 100).toFixed(2)}%`);
    }

    console.log('\n✅ BLOCK SHARE SYNC FINISHED 100%');

  } catch (e) {
    console.error('\n❌ BLOCK SHARE FAILED:', e);
  } finally {
    release();
  }
}

module.exports = { runBlockShareSync };
