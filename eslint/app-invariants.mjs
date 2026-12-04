const SQL_NOW = /\bnow\s*\(/;
const TABLE_WRITES = new Set(["insert", "update", "delete", "upsert"]);

function calleeName(node) {
  if (node.type === "Identifier") return node.name;
  if (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier"
  ) {
    return node.property.name;
  }
  return null;
}

function chunks(node) {
  if (node.type === "Literal" && typeof node.value === "string") return [node];
  if (node.type === "TemplateLiteral") return node.quasis;
  return [];
}

function chunkText(node) {
  if (node.type === "Literal") return node.value;
  return node.value.cooked ?? node.value.raw;
}

function isFromCall(node) {
  return node?.type === "CallExpression" && calleeName(node.callee) === "from";
}

const noSqlNow = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow SQL now() in query text. Read time from clock.now().",
    },
    schema: [],
    messages: {
      sqlNow:
        "Read time from clock.now() (src/server/clock.ts), not SQL now().",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (calleeName(node.callee) !== "query") return;
        for (const arg of node.arguments) {
          for (const chunk of chunks(arg)) {
            if (SQL_NOW.test(chunkText(chunk))) {
              context.report({ node: chunk, messageId: "sqlNow" });
            }
          }
        }
      },
    };
  },
};

const noBrowserTableWrite = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow direct table writes from browser code. Call the server API.",
    },
    schema: [],
    messages: {
      tableWrite:
        "Browsers call the API. Do not write a table with .from().insert/update/delete/upsert or .rpc().",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression") return;
        const name = calleeName(node.callee);
        if (name === "rpc") {
          context.report({ node, messageId: "tableWrite" });
          return;
        }
        if (TABLE_WRITES.has(name) && isFromCall(node.callee.object)) {
          context.report({ node, messageId: "tableWrite" });
        }
      },
    };
  },
};

const plugin = {
  meta: { name: "app", version: "1.0.0" },
  rules: {
    "no-sql-now": noSqlNow,
    "no-browser-table-write": noBrowserTableWrite,
  },
};

export default plugin;
