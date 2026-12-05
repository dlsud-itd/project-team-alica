const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function runGraphQL(query, variables = {}, retries = 4) {
  const payload = JSON.stringify({ query, variables });
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = spawnSync('gh', ['api', 'graphql', '--input', '-'], {
      input: payload,
      encoding: 'utf8'
    });
    if (res.status === 0) {
      const parsed = JSON.parse(res.stdout);
      if (parsed.errors && parsed.errors.length > 0) {
        throw new Error(`GraphQL errors: ${JSON.stringify(parsed.errors)}`);
      }
      return parsed.data;
    }
    const errText = res.stderr || res.stdout;
    console.warn(`[Attempt ${attempt}/${retries}] Network error: ${errText.trim()}`);
    if (attempt === retries) {
      throw new Error(`GraphQL failed after ${retries} attempts: ${errText}`);
    }
    const waitTime = attempt * 2000;
    const end = Date.now() + waitTime;
    while (Date.now() < end) {}
  }
}

const DEFAULT_PROJECT_ID = 'PVT_kwDOE7Uvos4BnDtX';

function getProjectId() {
  const idx = process.argv.indexOf('--project-id');
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return process.env.GITHUB_PROJECT_ID || DEFAULT_PROJECT_ID;
}

function buildBody(t) {
  const lines = [
    `### Deliverable`,
    t['Deliverable'] || 'N/A',
    '',
    `**WBS Ref:** ${t['WBS Ref']}`,
    `**Phase / Sprint:** ${t['Phase / Sprint']}`,
    `**Priority:** ${t['Priority']}`,
    `**Dates:** ${t['start_date']} to ${t['end_date']}`
  ];
  if (t['notes']) {
    lines.push(`**Ceremony / Meeting Notes:** ${t['notes']}`);
  }
  return lines.join('\n');
}

function resolveUserIds(logins) {
  const unique = [...new Set(logins.filter(Boolean))];
  if (unique.length === 0) return {};
  const fields = unique
    .map((login, idx) => `u${idx}: user(login: ${JSON.stringify(login)}) { id login }`)
    .join('\n');
  const data = runGraphQL(`query { ${fields} }`);
  const map = {};
  for (const val of Object.values(data)) {
    if (val && val.login && val.id) {
      map[val.login] = val.id;
    }
  }
  return map;
}

function fetchAllItems(projectId) {
  const items = [];
  let cursor = null;
  let hasNextPage = true;

  const itemsQuery = `
    query($id: ID!, $cursor: String) {
      node(id: $id) {
        ... on ProjectV2 {
          items(first: 100, after: $cursor) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              id
              content {
                ... on DraftIssue {
                  id
                }
              }
              titleVal: fieldValueByName(name: "Title") {
                ... on ProjectV2ItemFieldTextValue {
                  text
                }
              }
              wbsVal: fieldValueByName(name: "WBS Ref") {
                ... on ProjectV2ItemFieldTextValue {
                  text
                }
              }
            }
          }
        }
      }
    }
  `;

  while (hasNextPage) {
    const data = runGraphQL(itemsQuery, { id: projectId, cursor });
    const conn = data.node.items;
    items.push(...conn.nodes);
    hasNextPage = conn.pageInfo.hasNextPage;
    cursor = conn.pageInfo.endCursor;
  }
  return items;
}

function toGraphQLValue(val) {
  if (val.text !== undefined) return `{ text: ${JSON.stringify(val.text)} }`;
  if (val.date !== undefined) return `{ date: ${JSON.stringify(val.date)} }`;
  if (val.number !== undefined) return `{ number: ${val.number} }`;
  if (val.singleSelectOptionId !== undefined) {
    return `{ singleSelectOptionId: ${JSON.stringify(val.singleSelectOptionId)} }`;
  }
  throw new Error(`Unsupported value: ${JSON.stringify(val)}`);
}

async function main() {
  const projectId = getProjectId();
  const tasksFile = path.join(__dirname, 'timeline_tasks.json');
  const tasks = JSON.parse(fs.readFileSync(tasksFile, 'utf8'));
  console.log(`Loaded ${tasks.length} tasks from timeline_tasks.json`);

  console.log(`Fetching project metadata & fields for ${projectId}...`);
  const fieldsQuery = `
    query($id: ID!) {
      node(id: $id) {
        ... on ProjectV2 {
          title
          url
          fields(first: 50) {
            nodes {
              ... on ProjectV2Field {
                id
                name
                dataType
              }
              ... on ProjectV2SingleSelectField {
                id
                name
                dataType
                options {
                  id
                  name
                }
              }
            }
          }
        }
      }
    }
  `;
  const fieldsData = runGraphQL(fieldsQuery, { id: projectId });
  const projectTitle = fieldsData.node.title;
  const projectUrl = fieldsData.node.url;
  const fields = fieldsData.node.fields.nodes;
  const fieldMap = {};
  for (const f of fields) {
    fieldMap[f.name] = f;
  }
  console.log(`Target Project: ${projectTitle} (${projectUrl}) — ${fields.length} fields.`);

  const allLogins = tasks.flatMap(t => (Array.isArray(t.assignees) ? t.assignees : []));
  const userIdMap = resolveUserIds(allLogins);

  console.log('Fetching existing project items...');
  const existingItems = fetchAllItems(projectId);
  const byWbs = new Map();
  const byTitle = new Map();
  for (const it of existingItems) {
    const entry = {
      itemId: it.id,
      draftId: it.content?.id || null,
      title: it.titleVal?.text || '',
      wbs: it.wbsVal?.text || ''
    };
    if (entry.wbs) {
      if (!byWbs.has(entry.wbs)) byWbs.set(entry.wbs, []);
      byWbs.get(entry.wbs).push(entry);
    }
    if (entry.title) {
      if (!byTitle.has(entry.title)) byTitle.set(entry.title, []);
      byTitle.get(entry.title).push(entry);
    }
  }
  console.log(`Found ${existingItems.length} existing items in project.`);

  const createMutation = `
    mutation($projectId: ID!, $title: String!, $body: String!, $assigneeIds: [ID!]) {
      addProjectV2DraftIssue(input: { projectId: $projectId, title: $title, body: $body, assigneeIds: $assigneeIds }) {
        projectItem {
          id
          content {
            ... on DraftIssue {
              id
            }
          }
        }
      }
    }
  `;

  function buildFieldUpdates(itemId, t) {
    const updates = [];
    const addField = (fieldName, value) => {
      const field = fieldMap[fieldName];
      if (!field) return;
      updates.push({ fieldId: field.id, value });
    };
    const addSelect = (fieldName, optionName) => {
      const field = fieldMap[fieldName];
      if (!field || !optionName) return;
      const opt = field.options?.find(o => o.name.toLowerCase() === optionName.toLowerCase());
      if (!opt) return;
      updates.push({ fieldId: field.id, value: { singleSelectOptionId: opt.id } });
    };

    if (t['WBS Ref']) addField('WBS Ref', { text: String(t['WBS Ref']) });
    if (t['Deliverable']) addField('Deliverable', { text: String(t['Deliverable']) });
    if (t['start_date']) addField('Start Date', { date: String(t['start_date']) });
    if (t['end_date']) addField('End Date', { date: String(t['end_date']) });
    if (t['Progress'] !== undefined && t['Progress'] !== null) {
      addField('Progress', { number: Math.round(t['Progress'] * 100) });
    }
    if (t['Phase / Sprint']) addSelect('Phase / Sprint', t['Phase / Sprint']);

    if (t['Assigned Role']) {
      let roleVal = t['Assigned Role'];
      try {
        const parsed = JSON.parse(roleVal);
        if (Array.isArray(parsed) && parsed.length > 0) roleVal = parsed[0];
      } catch (e) {}
      addSelect('Assigned Role', roleVal);
    }

    if (t['Priority']) addSelect('Priority', t['Priority']);

    if (t['Status']) {
      let statusName = 'Todo';
      if (t['Status'] === 'Done') statusName = 'Done';
      else if (t['Status'] === 'Ongoing' || t['Status'] === 'In Progress') statusName = 'In Progress';
      else if (t['Status'] === 'Not Started' || t['Status'] === 'Todo') statusName = 'Todo';
      addSelect('Status', statusName);
    }

    return updates.map(u => ({ itemId, ...u }));
  }

  // First pass: create any missing DraftIssues
  const resolvedTasks = [];
  for (const t of tasks) {
    const title = `[${t['WBS Ref']}] ${t['Task Name']}`;
    const body = buildBody(t);
    const assigneeIds = (Array.isArray(t.assignees) ? t.assignees : [])
      .map(login => userIdMap[login])
      .filter(Boolean);

    let matches = byWbs.get(String(t['WBS Ref'])) || byTitle.get(title) || [];
    let createdNew = false;

    if (matches.length === 0) {
      const created = runGraphQL(createMutation, {
        projectId,
        title,
        body,
        assigneeIds
      });
      const item = created.addProjectV2DraftIssue.projectItem;
      matches = [{ itemId: item.id, draftId: item.content?.id || null, title, wbs: String(t['WBS Ref']) }];
      byWbs.set(String(t['WBS Ref']), matches);
      createdNew = true;
      console.log(`Created draft item: ${title}`);
    }

    resolvedTasks.push({ t, title, body, assigneeIds, matches, createdNew });
  }

  // Second pass: batch DraftIssue updates and field updates into chunks of 30 mutations per GraphQL call
  const mutationOps = [];
  for (const { t, title, body, assigneeIds, matches, createdNew } of resolvedTasks) {
    for (const m of matches) {
      if (!createdNew && m.draftId) {
        const assigneesLit = `[${assigneeIds.map(id => JSON.stringify(id)).join(', ')}]`;
        mutationOps.push(
          `updateProjectV2DraftIssue(input: { draftIssueId: ${JSON.stringify(m.draftId)}, title: ${JSON.stringify(title)}, body: ${JSON.stringify(body)}, assigneeIds: ${assigneesLit} }) { draftIssue { id } }`
        );
      }
      for (const u of buildFieldUpdates(m.itemId, t)) {
        mutationOps.push(
          `updateProjectV2ItemFieldValue(input: { projectId: ${JSON.stringify(projectId)}, itemId: ${JSON.stringify(u.itemId)}, fieldId: ${JSON.stringify(u.fieldId)}, value: ${toGraphQLValue(u.value)} }) { projectV2Item { id } }`
        );
      }
    }
  }

  const CHUNK_SIZE = 30;
  const totalChunks = Math.ceil(mutationOps.length / CHUNK_SIZE);
  console.log(`Executing ${mutationOps.length} mutations in ${totalChunks} batched GraphQL calls...`);

  for (let c = 0; c < totalChunks; c++) {
    const chunk = mutationOps.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
    const body = chunk.map((op, idx) => `m${idx}: ${op}`).join('\n');
    runGraphQL(`mutation {\n${body}\n}`);
    console.log(`[Batch ${c + 1}/${totalChunks}] Applied ${chunk.length} updates.`);
  }

  console.log(`\nSuccess! All ${tasks.length} tasks synced to GitHub Project: ${projectUrl}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
