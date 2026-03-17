/*const sequelize = require('./config/db');

exports.blockShareUsers = async () => {
  const LOCK_ID = 88337711;
  const BATCH = 12000;
  let lastId = 0;
  let processed = 0;

  try {
    // 🔒 Mutex Lock
    const [lock] = await sequelize.query(
      `SELECT pg_try_advisory_lock(${LOCK_ID}) AS locked`
    );
    if (!lock[0].locked) return; // silently skip if already running

    console.log('🔐 BLOCK SHARE CRON STARTED');

    // Reset all users
    await sequelize.query(`UPDATE users SET is_share = 1`);

    const filters = await sequelize.query(`
      SELECT category, UPPER(TRIM(value)) AS value
      FROM filter_masters WHERE status = 0
    `, { type: sequelize.QueryTypes.SELECT });

    if (!filters.length) return;

    const OR_SQL = filters
      .map(f => `UPPER(TRIM("${f.category}")) LIKE '%${f.value}%'`)
      .join(' OR ');

    const total = await sequelize.query(
      `SELECT COUNT(*) FROM users WHERE ${OR_SQL}`,
      { type: sequelize.QueryTypes.SELECT }
    );

    const TOTAL_MATCH = parseInt(total[0].count);

    while (true) {
      const rows = await sequelize.query(`
        WITH batch AS (
          SELECT id FROM users
          WHERE id > ${lastId} AND (${OR_SQL})
          ORDER BY id LIMIT ${BATCH}
        )
        UPDATE users SET is_share = 0
        FROM batch WHERE users.id = batch.id
        RETURNING users.id
      `, { type: sequelize.QueryTypes.SELECT });

      if (!rows.length) break;

      lastId = rows[rows.length - 1].id;
      processed += rows.length;

      const percent = ((processed / TOTAL_MATCH) * 100).toFixed(1);
      process.stdout.write(`\r⏳ Processing: ${percent}%   `);
    }

    console.log(`\n✅ BLOCK SHARE DONE (${processed}/${TOTAL_MATCH})`);

  } catch (err) {
    console.error('❌ BLOCK SHARE FAILED:', err);
  } finally {
    await sequelize.query(`SELECT pg_advisory_unlock(${LOCK_ID})`);
  }
};
*/


