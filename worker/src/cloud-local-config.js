// Offline preparation only: a separate local config, never a production deploy config.
export function localCloudConfig(base){
 if(base?.name!=='repo-autopilot-chat'||base.main!=='src/index.js'||!Array.isArray(base.durable_objects?.bindings)||!Array.isArray(base.migrations)||base.durable_objects.bindings.length!==1||base.durable_objects.bindings[0].name!=='CHAT'||base.durable_objects.bindings[0].class_name!=='ChatStore'||base.migrations.length!==1||base.migrations[0].tag!=='v1'||JSON.stringify(base.migrations[0].new_sqlite_classes)!=='["ChatStore"]')throw Error('Unexpected base configuration');
 // Explicit projection; never copy services, account IDs, secrets, routes or production vars.
 return {name:'repo-autopilot-cloud-local',main:'src/index.js',compatibility_date:base.compatibility_date,
  durable_objects:{bindings:[{name:'CHAT',class_name:'ChatStore'},{name:'CLOUD_REFERENCE',class_name:'CloudReference'}]},
  migrations:[{tag:'v1',new_sqlite_classes:['ChatStore','CloudReference']}],
  vars:{REPOSITORY:'local/fixture',AUTOPILOT_USER:'local',GITHUB_CLIENT_ID:'local'},
  workers_dev:false,preview_urls:false};
}
