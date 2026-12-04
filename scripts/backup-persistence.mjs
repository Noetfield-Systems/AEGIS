import {openPersistence} from '../security/persistence.mjs';import {resolve} from 'node:path';
const dir=process.env.DATA_DIR,dest=process.argv[2];if(!dir||!dest)throw Error('DATA_DIR and new backup file path required');const db=openPersistence(dir);try{await db.snapshot(resolve(dest));console.log('AEGIS_TRANSACTIONAL_BACKUP_INTEGRITY_OK')}finally{db.close()}
