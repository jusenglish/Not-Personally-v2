import {DatabaseSync} from 'node:sqlite';
import {readFileSync, mkdirSync} from 'node:fs';
import {dirname} from 'node:path';

export function openRooms(path) {
  if (path !== ':memory:') mkdirSync(dirname(path),{recursive:true});
  const connection=new DatabaseSync(path);
  connection.exec('PRAGMA journal_mode=WAL');
  connection.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  return {
    close:()=>connection.close(),
    prepare(sql) {
      const statement=connection.prepare(sql);
      return {bind(...args) {return {
        first:()=>statement.get(...args),
        run:()=>({meta:statement.run(...args)})
      };}};
    }
  };
}
