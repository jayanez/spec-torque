// src/locales/en.json
var en_default = {
  lifecycle: {
    meaning: {
      heading_one: "This batch removes or changes an obligation, quantity, prohibition, identifier or whole sentence in {{count}} place. Nothing has been written.",
      heading_other: "This batch removes or changes obligations, quantities, prohibitions, identifiers or whole sentences in {{count}} places. Nothing has been written.",
      removed: "This sentence is no longer in the field.",
      reordered: "The same words are in a different order.",
      unread: "SpecTorque could not compare this field. Compare its complete values in the plan.",
      accept: "accept {{number}}",
      prompt: 'To accept this change, type "{{word}}". Anything else cancels the whole batch:',
      cancelled: "Batch cancelled. Nothing was written."
    },
    connection: {
      sources: "Sources",
      changeSource: "Change source\u2026",
      activeSource: "Active source",
      availableSources: "Available sources",
      resumePrevious: "Resume previous review",
      currentProject: "Current project",
      online: "Online sources",
      learn: "Learn with examples",
      publicHint: "Public Markdown \xB7 no token",
      readOnlyLabel: "Read-only connection",
      refreshOpen: "Refresh and open in Analyze",
      readOpen: "Read and open in Analyze",
      captureItems: "Items",
      captureEvidence: "Capture evidence",
      openExample: "Open an example",
      emptyRepository: "This repository has no specifications yet",
      empty: "This capture contains no visible items in the selected scope.",
      pagination: "The capture reached a GitHub pagination limit. Some cards or fields may be missing.",
      sizeLimited: "This capture reached the 1 MB limit. It holds the first {{kept}} of {{total}} cards. The rest are not included.",
      sizeLimitedSelection: "This capture reached the 1 MB limit. It holds {{kept}} of the {{total}} items that could be read. Select fewer items to read the rest.",
      publicGitHub: "GitHub repository",
      files: "Markdown files or folder",
      repository: "Local repository",
      readOnly: "Read-only provider connection. Requests run when you connect, choose a scope or read.",
      scope: "Scope",
      organization: "Azure DevOps organization",
      site: "Jira site",
      project: "Project",
      area: "Area path",
      criteria: "Acceptance criteria field",
      ids: "Item IDs, separated by commas",
      authentication: "Credential type",
      entra: "Microsoft Entra access token",
      pat: "Azure personal access token",
      email: "Jira account email",
      token: "Access token",
      connect: "Connect",
      connecting: "Verifying the credential\u2026",
      reading: "Reading selected items\u2026",
      disconnect: "Disconnect",
      cancel: "Cancel connection",
      invalid: "The provider could not verify this scope. Choose it again or check the item identifiers.",
      denied: "Could not connect: the provider did not give the expected answer. Check the token, its permissions, and the organization or site if you entered one.",
      tokenRejected: "The provider rejected the token. Copy it whole again and check that it has not expired or been revoked.",
      tokenRejectedAzure: "Azure DevOps rejected the token. Copy it whole again and check that it has not expired, belongs to this organization, matches the credential type and has the minimum permissions.",
      tokenRejectedJira: "Atlassian rejected the credential. Copy the whole token again and check the site, the account email, the credential type and the permissions. A new token can take a minute to work.",
      tokenForbidden: "The provider denied access. The token lacks a permission, or your account does not have access. Compare the token with the minimum permissions.",
      rate: "The provider reached its request limit. Try again after the limit resets.",
      expired: "The session ended. Connect again to continue; your choices are kept.",
      changed: "The provider project changed. Verify the scope and connect again.",
      limit: "This Workbench has reached its connection limit. Disconnect another session or wait for it to expire.",
      busy: "A read is already running.",
      unavailable: "The provider connection could not complete. Try again.",
      stepCredential: "Authenticate",
      stepScope: "Choose the scope",
      stepItems: "Select items",
      stepRead: "Read",
      steps: "Connection steps",
      stepDone: "done",
      organizationHint: "Name or URL, such as dev.azure.com/contoso.",
      siteHint: "Name or URL, such as contoso.atlassian.net.",
      tokenHelp: "Need a token?",
      createToken: "Create token in {{provider}}",
      newTab: "opens in a new tab",
      needOrganization: "Enter the organization to open its token page.",
      permissions: "Minimum permissions",
      githubScopes: "Classic token with read:project. Add repo only when the Project holds issues from private repositories. Without it, those cards are captured as partial.",
      githubWhy: "GitHub fine-grained tokens cannot read personal Projects.",
      azureScopes: "Work Items (Read) and Project and Team (Read), for this organization only.",
      entraCommand: "With a signed-in Azure CLI, this command prints a token:",
      copy: "Copy command",
      copied: "Copied",
      jiraScopes: "Scopes read:jira-work and read:jira-user. The token is sent to api.atlassian.com for this site.",
      memory: "The token stays in this local server's memory for up to 30 minutes. Disconnecting, or reloading or closing this page, clears it.",
      connectedAs: "Connected as {{account}}",
      expiresIn: "Session expires in {{time}}",
      githubProject: "Personal Project",
      search: "Type to search",
      noMatch: "No matches",
      criteriaNone: "This site has no paragraph custom field. Ask a Jira administrator which field holds the acceptance criteria.",
      suggested: "suggested",
      loading: "Loading from {{provider}}\u2026",
      noProjects: "This credential sees no projects. Check its permissions.",
      listLimited: "Not everything is listed. Add the missing IDs by hand.",
      filterItems: "Filter items",
      selectAll: "Select all shown",
      clearSelection: "Clear selection",
      selected_one: "{{count}} selected",
      selected_other: "{{count}} selected",
      areaOnly: "Only items directly in this area are listed. For those in an area below it, choose that area.",
      noItems: "No stories or tasks in this scope.",
      unsupportedType: "This item type is not read.",
      manualIds: "Add IDs manually",
      add: "Add",
      allCards: "The whole Project is read, up to {{cards}} cards or {{size}} MB.",
      openOnly: "Open cards only",
      openOnlyHint: "Leaves out closed issues and pull requests. Drafts are included.",
      openCards: "All the open cards are read, up to {{cards}} cards or {{size}} MB.",
      account: "Account",
      items: "Items",
      fieldTenant: "No organization or site with this name. Use the name, or paste its URL.",
      fieldEmail: "Enter the email of the Atlassian account.",
      fieldToken: "Paste the whole token, without spaces.",
      inUse: "In use",
      connectedBadge: "Connected",
      providerConnected: "{{provider}} connected",
      provenance: "Provenance",
      provider: "Provider",
      capturedAt: "Captured",
      revision: "Revision",
      fields: "Fields",
      rawEvidence: "Evidence as text",
      dependsOn: "Depends on",
      about: {
        repository: "The specs in the folder this Workbench was started in.",
        folder: "Read a project folder from this computer. Nothing is uploaded.",
        files: "Open individual Markdown files. Nothing is uploaded.",
        draft: "Paste a draft and review it before it is a file.",
        snapshot: "Inspect a capture that was exported earlier, offline.",
        "public-github": "Read the Markdown of a public repository. No token.",
        "azure-devops": "Read user stories and tasks from one area, with their descriptions and acceptance criteria.",
        "jira-cloud": "Read stories and tasks from one project, with their descriptions and acceptance criteria.",
        "github-projects": "Read the cards and issues of one of your personal Projects.",
        examples: "Try the Workbench with sample specs."
      },
      fieldState: "State",
      fieldCriteria: "Acceptance criteria",
      fieldBody: "Description",
      kind: {
        requirement: "Requirement",
        task: "Task",
        decision: "Decision",
        specification: "Specification"
      },
      retry: "Load again",
      scoped: "Token with scopes (recommended)",
      classic: "Token without scopes",
      jiraClassicHelp: "A token without scopes carries the full access of your account. It is sent to the site itself.",
      refused: "The provider refused this request. Check the permissions of the token for this project.",
      refusedAzure: "The provider denied access. The token needs Work Items (Read) and Project and Team (Read), and your account needs access to this project. The connection stays open. To use another token, disconnect first.",
      refusedJira: "The provider denied access. A token with scopes needs read:jira-work and read:jira-user, and your account needs access to this project. The connection stays open. To use another token, disconnect first.",
      readProjectMissing: "This token does not have the read:project permission, which GitHub requires to read Projects. Create one with it and connect again.",
      reloadItems: "Reload list",
      expiresSoon: "The session ends in less than two minutes. Your choices are kept.",
      scopeLimited: "Not everything the provider holds is listed here.",
      rejected: "The provider no longer accepts this credential. Connect again; your choices are kept.",
      cut_one: "{{count}} item was not added: one read holds up to {{items}}.",
      cut_other: "{{count}} items were not added: one read holds up to {{items}}.",
      tooManyIds: "Enter at most {{items}} IDs."
    },
    "review-heading": "Wording review of mapped fields",
    "field-reviewed": "reviewed text",
    "field-empty": "no supported prose",
    "review-no-fields": "No requirement or acceptance criteria fields are mapped for this item type.",
    "review-no-findings": "The checks found no wording issues in the reviewed text.",
    "not-evaluated": {
      line: "Not evaluated by this review: {{list}}",
      quotes_one: "{{count}} quote",
      quotes_other: "{{count}} quotes",
      "code-blocks_one": "{{count}} code block",
      "code-blocks_other": "{{count}} code blocks",
      headings_one: "{{count}} heading",
      headings_other: "{{count}} headings"
    },
    "review-usage": "--review-fields requires an exact --item and a --profile file.",
    "profile-invalid": "The file is not a valid Lifecycle source profile.",
    "profile-scope-mismatch": "The Lifecycle observations must share provider, origin, project, mode and scope. Compared snapshots also need the same language and observation type.",
    "profile-heading": "Portable mappings",
    "binding-matched": "matched",
    "binding-ambiguous": "ambiguous binding",
    "binding-missing": "missing from this scope",
    "field-authority": "- {{field}} ({{itemKind}}) \xB7 {{authority}}",
    "local-authority": "local authority",
    "external-authority": "external authority",
    "impact-heading": "Potential impact compared with {{revision}}",
    "field-changed": "changed content",
    "revision-changed": "changed revision",
    "presence-changed": "changed field presence",
    "item-unavailable": "- {{item}} cannot be compared.",
    "link-unknown": "- Dependency of {{from}} on {{to}} has unknown coverage.",
    affected: "- {{item}} may be affected through {{via}}.",
    "external-only": "External-only snapshot",
    hybrid: "Hybrid snapshot",
    dependency: "  Dependency {{id}}",
    "dependencies-unread": "Its dependencies were not read.",
    heading: "Inspect a Lifecycle snapshot",
    localImport: "The selected file is read in this browser session.",
    file: "Snapshot file",
    clear: "Clear snapshot",
    loaded: "Snapshot loaded",
    snapshot: "Lifecycle snapshot for {{provider}} project {{project}} \xB7 {{origin}}",
    imported: "Imported observation. Provider access and current state have not been verified.",
    coverage: "Scope {{scope}} has {{coverage}} coverage.",
    captured: "Captured {{at}} at revision {{revision}}.",
    synthetic: "Synthetic fixture",
    complete: "complete",
    partial: "partial",
    observed: "observed in snapshot",
    absent: "absent in snapshot",
    unknown: "unknown",
    unsupported: "unsupported",
    "snapshot-too-large": "The snapshot exceeds 1 MB.",
    "capture-too-large": "The selected items exceed the 1 MB limit of a capture. Pass fewer --ids.",
    "snapshot-invalid": "The file is not a valid Lifecycle snapshot.",
    "snapshot-unreadable": "Could not read the snapshot as a regular file.",
    "item-unknown": "The selected item is outside the snapshot scope.",
    "snapshot-usage": "Provide a local snapshot file and optionally an exact --item ID.",
    reading: {
      search: "Search all content",
      filters: "Filters",
      shown: "{{shown}} of {{count}}",
      clear: "Clear filters",
      summary: "Summary",
      summaryHint: "What was read and what is missing",
      browse: "Browse items",
      list: "List",
      previous: "Previous",
      next: "Next",
      hiddenCard: "Card without access",
      foundIn: "Found in: {{field}}",
      fieldTitle: "Title",
      partOf: "Part of",
      technical: "Technical data",
      missing: "What is missing",
      review: "To review",
      excluded_one: "{{count}} card that is not open was left out, as you chose.",
      excluded_other: "{{count}} cards that are not open were left out, as you chose.",
      rawTerms: "This text uses the terms of the file: \u201Cobserved\u201D is read, \u201Cabsent\u201D is empty, \u201Cunknown\u201D is not received, and \u201Cpartial\u201D means that some data is missing.",
      type: {
        issue: "Issue",
        draft: "Draft",
        pullRequest: "Pull request"
      },
      chip: {
        content: "Incomplete",
        hidden: "No access",
        unread: "Not read",
        blank: "Empty"
      },
      filter: {
        content: "Content not read",
        hidden: "No access",
        unread: "Not read",
        blank: "No description or criteria",
        blankBody: "No description",
        blankCriteria: "No criteria"
      },
      mark: {
        content: "Incomplete",
        hidden: "No access",
        unread: "Not read"
      },
      field: {
        observed: "Read",
        absent: "Empty",
        unknown: "Not received",
        unsupported: "Not supported"
      },
      status: {
        complete: "Full read",
        content: "Content read",
        incomplete: "Incomplete read",
        none: "Nothing read"
      },
      headline: {
        items_one: "{{count}} item in this read",
        items_other: "{{count}} items in this read",
        cards: "{{count}} of {{total}} cards in this read",
        selected: "{{count}} of {{total}} selected in this read"
      },
      itemHidden: "The provider did not hand over the content of this card.",
      itemMissing: "Not read: {{fields}}.",
      itemExtra: "Its text was read. Not all of its additional data is included.",
      itemBlank: "At the source, the description or the criteria are empty.",
      itemBlankBody: "At the source, the description is empty.",
      itemBlankCriteria: "At the source, the criteria are empty.",
      gap: {
        size_one: "{{count}} does not fit in {{size}} MB",
        size_other: "{{count}} do not fit in {{size}} MB",
        cards_one: "{{count}} is over the limit of {{limit}} cards",
        cards_other: "{{count}} are over the limit of {{limit}} cards",
        returned_one: "{{count}} selected item did not arrive",
        returned_other: "{{count}} selected items did not arrive",
        hidden_one: "{{count}} card without access",
        hidden_other: "{{count}} cards without access",
        hiddenRepo_one: "{{count}} card without access (token without repo)",
        hiddenRepo_other: "{{count}} cards without access (token without repo)",
        content_one: "{{count}} with content not read",
        content_other: "{{count}} with content not read",
        unread_one: "{{count}} item not read",
        unread_other: "{{count}} items not read",
        fields: "Fields of the cards with the most data",
        other: "The source did not return everything",
        extra_one: "Additional data of {{count}} item",
        extra_other: "Additional data of {{count}} items",
        blank_one: "{{count}} without a description or criteria",
        blank_other: "{{count}} without a description or criteria",
        blankBody_one: "{{count}} without a description",
        blankBody_other: "{{count}} without a description",
        blankCriteria_one: "{{count}} without criteria",
        blankCriteria_other: "{{count}} without criteria"
      },
      title: {
        size: "Limit of {{size}} MB per read",
        cards: "Limit of {{limit}} cards",
        fields: "Fields per card",
        returned: "Selected items that did not arrive",
        extra: "Additional data not included",
        fieldStates: "What each label means"
      },
      why: {
        complete: "Every item and field in this scope was read.",
        content: "The text of every item in the list was read. Other provider data is missing, and the read does not record which.",
        incomplete: "Items, or part of their content, are missing. The summary says what. SpecTorque never fills in what it could not read.",
        none: "Nothing in this scope could be read.",
        sizeProject: "One read holds up to {{size}} MB. It includes the first cards of the Project that fit. To make room, read the open cards only, split the Project or archive the cards you do not need.",
        sizeOpen: "One read holds up to {{size}} MB. It includes the first open cards of the Project that fit. To read the others, split the Project.",
        sizeSelection: "One read holds up to {{size}} MB. Select fewer items and read the others separately.",
        cards: "Up to {{limit}} cards of each Project are read, in its order. To make room, read the open cards only or split the Project.",
        cardsOpen: "Up to {{limit}} open cards of each Project are read, in its order. To read the others, split the Project.",
        fields: "A limited number of Project fields is read for each card. Some card has more. The read does not record which.",
        returned: "The provider did not return them, they are outside the chosen scope, or their type is not supported. Check their IDs and your permissions.",
        hidden: "The provider did not hand over its content. This usually means that the token cannot see the repository of the card.",
        hiddenRepo: "GitHub shows the content of private repositories only to tokens with the repo permission, and this one does not have it. That may be the cause: if your account can see the repository of the card, connect with a token that has read:project and repo.",
        missing: "A field did not arrive from the provider, is over the size limit, or has a format that cannot be read. Each item says which.",
        other: "Some items or data were not available. The read does not record which.",
        extra: "Its text was read. The provider also holds other data, such as labels, milestones or hierarchy, that the read does not fully include.",
        blank: "The field exists at the source, but it is empty. This is not a reading failure.",
        fieldStates: "Read: the original text is kept here. Empty: the source holds no text. Not received: the provider did not send it. Not supported: it is too long or its format cannot be read."
      }
    }
  },
  ui: {
    common: {
      findings_one: "{{count}} finding",
      findings_other: "{{count}} findings",
      allDocuments: "All documents",
      artifacts: "Documents",
      sourceText: "Document text",
      workspace: "Workspace",
      operationFailed: "Operation failed."
    },
    language: {
      switch: "Switch to Spanish",
      other: "Spanish"
    },
    panels: {
      expand: "Expand {{name}}",
      collapse: "Collapse {{name}}",
      resize: "Resize {{name}}"
    },
    radar: {
      label: "EPIC dimensions chart. Unknown dimensions have no score marker."
    },
    planning: {
      title: "Planning",
      separate: "Reads your planning files. It does not change the EPIC score or the downloaded report.",
      disk: "Reads saved files. Impact compares against the server base or HEAD.",
      memory: "Open a local project to compare changes.",
      status: "Status",
      roadmap: "Roadmap",
      impact: "Impact",
      views: "Planning views",
      open: "Open {{path}}, cited at line {{line}}",
      revisionMismatch: "This citation is from a different revision. Refresh the workspace to open it.",
      statusPurpose: "See what needs review in each item.",
      roadmapPurpose: "See what comes first based on declared dependencies.",
      impactPurpose: "See what a change may affect.",
      next: "Next step: {{action}}",
      dependencyOrder: "Order from declared dependencies",
      noDependencies: "These documents declare no dependencies between items.",
      noOrder: "No dependency order is available for the items in this view. Review the evidence below.",
      loading: "Reading the report\u2026",
      loaded_one: "{{view}}: {{count}} item read.",
      loaded_other: "{{view}}: {{count}} items read."
    },
    app: {
      title: "Specification workbench",
      connected: "Local workspace connected",
      browserEngine: "Browser engine",
      mainNavigation: "Main navigation",
      tabAnalyze: "Analyze",
      tabBuild: "Build a spec",
      tabHistory: "History",
      tabConnect: "Connect agents",
      versions: "Engine {{engine}} \xB7 Rubric {{rubric}}",
      heuristic: "EPIC heuristic",
      rubric: "Rubric {{version}}",
      incomplete: "Incomplete",
      dismiss: "Dismiss",
      analyzing: "Analyzing documents\u2026",
      confirmDiscardLoad: "Load other documents and discard your unsaved work? Your edits and their undo steps will be lost. Cancel to return and export them.",
      confirmDiscardProposal: "Discard the unaccepted proposed replacement?",
      loaded: "Documents loaded.",
      localWorkTree: "Local work tree",
      chooseFeature: "No documents loaded yet. This work tree has too many documents to read at once: choose a feature under Documents to assess it.",
      scopeUpdated: "Scope updated.",
      sourceNotLoaded: "The document is not loaded.",
      changedOnDisk: "The file changed on disk. Refresh the workspace explicitly to inspect it.",
      changedReviewAgain: "The active documents changed. Review the proposal again.",
      changedReload: "The active documents changed. Refresh the workspace explicitly.",
      savedReload: "Files were saved. Refresh the workspace explicitly.",
      accepted: "Change accepted. Assessment updated.",
      undone: "Change undone.",
      saved: "Documents saved.",
      proposalRejected: "Proposal rejected.",
      historyTitle: "Assessment history",
      historyIntro: "This session only: the last {{reports}} analyses. Comparisons use the same rubric; a score change does not establish better software.",
      historyChanged: "Changed on this branch",
      export: "Export",
      heading: "Find where your agent would have to guess",
      newSpec: "New specification",
      scope: "Assessed:",
      start: {
        none: "SpecTorque read this folder and found no specification documents. Choose how to start.",
        folder: "Open folder:",
        new: "Answer a few questions and get a first draft.",
        import: "Review Markdown files from this computer.",
        providerName: "Connect a provider",
        provider: "Read work items from Azure Boards, Jira Cloud or GitHub Projects.",
        example: "See a finished review before you use your own documents."
      },
      overview: "Assessment overview",
      epicAssessment: "EPIC assessment",
      partialAssessment: "Partial assessment",
      heuristicRubric: "Heuristic rubric",
      dimensionsAssessed: "{{assessed}}/10 dimensions assessed",
      reachable: "Highest reachable: {{value}}",
      unknownsVisible: "Unknowns remain visible.",
      unknown: "Unknown",
      findingsLabel_one: "finding",
      findingsLabel_other: "findings",
      decisionMarkers_one: "recognized decision marker",
      decisionMarkers_other: "recognized decision markers",
      references: "references",
      unassessed: "unassessed practices",
      methodNote: "Rules identify evidence; they do not certify correctness or completeness. Product decisions remain yours.",
      report: "Report",
      undo: "Undo",
      saveNew: "Save as new files",
      viewFindings: "Findings",
      viewPractices: "40 practices",
      viewTraceability: "Traceability",
      viewDecisions: "Decisions",
      filterFindings: "Filter findings",
      allSeverities: "All severities",
      errors: "Errors",
      warnings: "Warnings",
      noFindings: "No findings for this filter. Also review practices and recognized decision markers.",
      noDecisions: "No recognized decision markers. Only lines of specifications, plans and tasks marked NEEDS CLARIFICATION or PENDIENTE DE ACLARAR, or matching the markers and headings in .spectorque.json (specs.decisions), are counted; decisions written another way are not.",
      linked: "Linked",
      unresolved: "Unresolved",
      noReferences: "No requirement references found between the selected documents.",
      linkNote: "A link does not establish that code implements a requirement.",
      previous: "Previous assessment",
      inMemory: "In memory",
      selectArtifact: "Select a document",
      editor: "Document text editor",
      directEdits: "Direct edits stay in memory. Export the documents to keep them.",
      footer: "Evidence before assumptions.",
      creditSplit: "automatic {{automatic}} \xB7 +{{confirmed}} confirmed"
    },
    builder: {
      title: "From intent to reviewable documents",
      intro: "Unknowns become questions, not invented product decisions.",
      steps: "Builder steps",
      stepPurpose: "Purpose",
      stepBehavior: "Behavior",
      stepBoundaries: "Boundaries",
      stepVerification: "Verification",
      name: "Project name",
      namePlaceholder: "Room booking",
      purpose: "What problem does it solve?",
      purposePlaceholder: "Describe the outcome the user needs.",
      actors: "Who uses it?",
      actorsPlaceholder: "Actors and known permissions.",
      behavior: "What must it do?",
      behaviorPlaceholder: "One behavior per line. Use MUST, SHOULD or MAY intentionally.",
      exclusions: "What is outside the scope?",
      exclusionsPlaceholder: "Explicit boundaries and exclusions.",
      privacy: "What data and security constraints apply?",
      privacyPlaceholder: "Also state if none apply, and why.",
      success: "How will it be verified?",
      successPlaceholder: "Observable criteria per requirement; use only decided values.",
      dependencies: "What does it depend on?",
      dependenciesPlaceholder: "Assumptions, services and prerequisites.",
      failures: "What happens on failure?",
      failuresPlaceholder: "Invalid input, limits and unavailable dependencies.",
      timeoutHint: "Clarify timeout behavior and who decides retry limits.",
      back: "Back",
      continue: "Continue",
      create: "Create and analyze draft",
      required: "Provide a name, purpose and at least one behavior.",
      questions: "Which questions are still open?",
      questionsPlaceholder: "One question per line. They stay open in the draft.",
      against: "Draft against {{feature}}: its ID families, next free numbers and folder prefix",
      unknownFeature: "Unknown feature: {{feature}}.",
      unsupportedLayout: "This draft cannot follow {{feature}}: only Spec Kit and generic folders are supported.",
      outputExists: "{{folder}} already holds documents; choose another name."
    },
    review: {
      title: "Refine with evidence",
      humanReview: "Human review",
      selectFinding: "Select a finding to review its source and propose a change.",
      clarificationQuestion: "Clarification question",
      reviewNeeded: "Review needed",
      noClarification: "No clarification question",
      proposedReplacement: "Proposed replacement",
      defineWord: "define {{word}}",
      markClarification: "Mark clarification",
      reviewDifference: "Review difference",
      modelAssistance: "Model assistance",
      modelRoute: "Model route",
      currentAgent: "My current agent",
      shareContext: "Share the context with your agent. The app makes no additional model call.",
      exportContext: "Export context",
      model: "Model",
      installedModel: "Your installed model",
      modelId: "Your model ID",
      apiKeyMemory: "API key \xB7 memory only",
      openaiNotice: "Clicking sends the source and context to OpenAI using your account and its pricing.",
      ollamaNotice: "Sent to the Ollama service on this computer.",
      requesting: "Requesting\u2026",
      requestProposal: "Request proposal",
      proposedChange: "Proposed change",
      originalWording: "Original wording",
      writeToDisk: "Write this change to the local workspace",
      reject: "Reject",
      accept: "Accept change"
    },
    connect: {
      title: "One engine, in your environment",
      intro: "Integrations share the same analysis and evidence. Check SpecTorque {{version}} against the tested-version matrix before installing.",
      claudeSurface: "Plugin + native Mod",
      claudeThen: "Run /spectorque",
      codexSurface: "Plugin + inline viewer",
      codexThen: "Trust the local worktree, choose $spec-setup from the $ menu, confirm the root and approve the protected write. Open a new local chat for $spec-view.",
      opencodeSurface: "Tools + terminal panel",
      opencodeThen: "Add the entry to plugins in ~/.config/opencode/cli.json, restart OpenCode, then /spectorque",
      piSurface: "Commands + widgets",
      piThen: 'Then /spectorque. In ThinkRail, first add "npm:pi-spectorque" to packages in the project\u2019s .pi/settings.json and trust the project',
      vscodeSurface: "Extension + workbench panel",
      vscodeThen: "Run SpecTorque: Open Specification Workbench",
      mcpTitle: "MCP server",
      fromNpm: "From npm, in any MCP client:",
      fromCheckout: "From a local checkout:",
      noWrites: "MCP proposals do not write files. Review and apply in the workbench or through your agent\u2019s own editing tools.",
      copy: "Copy",
      copied: "Copied",
      copyFor: "Copy the {{name}} snippet",
      copyFailed: "Not copied"
    },
    scopedReview: {
      unreachable: "The local workbench is not reachable. Restart it, open the address it prints with ?review=1 and paste the review data again. No file was written.",
      rejected: "Change rejected. No file was written.",
      reviewFailed: "Review failed.",
      saved: "Change saved. Refresh the selected scope in Codex.",
      saveFailed: "Save failed.",
      title: "Review a Codex change",
      input: "Review data from the Codex viewer",
      verify: "Verify review",
      verified: "Verified difference",
      before: "Before",
      after: "After",
      reject: "Reject change",
      approve: "Approve and write to disk",
      invalid: "The review data is not valid. Copy it again from the Codex viewer. No file was written."
    },
    scopedExport: {
      unavailable: "Export unavailable.",
      requested: "Download requested.",
      unreachable: "The local workbench is not reachable. Restart it, open the address it prints with ?export=1 and paste the export selection again.",
      failed: "Export failed.",
      title: "Export a Codex assessment",
      input: "Export selection from the Codex viewer",
      json: "Download JSON",
      zip: "Download ZIP",
      invalid: "The export selection is not valid. Copy it again from the Codex viewer."
    },
    connection: {
      notStarted: "Start the local workbench to use this connection: npm start.",
      unreachable: "The local workbench is not reachable. Restart it, open the address it prints and try again."
    },
    archive: {
      unsafePath: "Unsafe document export path.",
      duplicatePath: "Duplicate document export path on a portable filesystem.",
      tooLarge: "The document archive exceeds {{size}} MB. Export one feature at a time."
    },
    scope: {
      git: "{{detail}}",
      base: "{{detail}}",
      limit: "{{detail}}",
      feature: "{{detail}}",
      config: "{{detail}}",
      depth: "{{detail}}",
      size: "{{detail}}",
      path: "{{detail}}"
    },
    source: {
      tooManyFiles: "Import at most {{files}} Markdown files.",
      notMarkdown: "Use Markdown files smaller than {{size}} MB.",
      onlyTemplates: "Only templates were selected. Spec Kit and Spec Kitty templates are not analyzed.",
      duplicateNames: "Duplicate filenames: import one feature folder at a time.",
      importFolder: "Import project folder",
      noFolderDocuments: "The folder contains no recognized specification or planning files.",
      folderTooManyEntries: "Choose a folder with at most {{entries}} files, including ignored files.",
      folderTooManyDocuments: "Choose a folder with at most {{files}} recognized specification and planning files.",
      folderFileTooLarge: "Each specification or planning file can be at most {{size}} MB.",
      folderTooLarge: "The selected specification and planning files exceed {{total}} MB. Choose a smaller folder.",
      loadInterrupted: "The workbench changed while the source was loading. Try again once any edit has finished.",
      import: "Import files",
      importMenu: "Import",
      importFolderHint: "Keeps project paths and planning metadata.",
      importFilesHint: "Use individual Markdown files.",
      reviewDraft: "Review draft",
      reload: "Refresh local workspace",
      specText: "Paste the text you want to review",
      pastedName: "Pasted specification",
      analyzeText: "Analyze text",
      tooManyDocuments: "This work tree has {{total}} documents, more than {{limit}} read at once. Choose a feature.",
      repository: "Public GitHub repository or folder",
      importing: "Importing\u2026",
      findArtifacts: "Find documents",
      startServer: "Start the local server to connect GitHub and workspace files.",
      archived: "archive",
      rootFeature: "Top folder",
      reading: "Reading\u2026",
      changedMark: "Changed",
      loose: "Outside a feature",
      inText: "Found in its text",
      searchNames: "Search by name",
      clearSearch: "Clear search",
      changedHint: "The features this branch changes",
      allHint: "Every feature, assessed together",
      featureList: "Features and documents",
      noDocuments: "No documents",
      documents_one: "{{count}} document",
      documents_other: "{{count}} documents",
      features_one: "{{count}} feature",
      features_other: "{{count}} features",
      featureGone: "{{feature}} is no longer in this source. All its documents are shown.",
      samples: "Explore samples",
      ambiguousDraft: "Ambiguous draft",
      fullSample: "Spec + plan + tasks",
      privacy: "Local analysis. No telemetry.",
      change: "Change",
      readAt: "Read at {{time}}",
      notUploaded: "Nothing is uploaded",
      draftLines_one: "spec.md \xB7 {{count}} line",
      draftLines_other: "spec.md \xB7 {{count}} lines",
      notAFile: "Not a file yet",
      notYours: "Not your project",
      anotherExample: "Another example",
      refresh: "Refresh",
      refreshing: "Refreshing\u2026",
      capturedOn: "Captured {{at}}",
      items_one: "{{count}} item",
      items_other: "{{count}} items",
      sessionExpired: "Session ended",
      reconnect: "Reconnect",
      importedSnapshot: "Imported snapshot",
      reimport: "Import again",
      status: {
        disk: "On disk",
        memory: "In memory",
        unsaved: "Not saved",
        noToken: "No token",
        readOnly: "Read-only",
        offline: "Offline",
        demo: "Demo"
      },
      sessionLeft: "{{time}} left"
    },
    confirm: {
      heading: "Human confirmation",
      explain: "No check can verify this practice. Cite the lines you reviewed and confirm it. The confirmation counts only while the documents you cite stay unchanged.",
      evidence: "Lines you reviewed for {{practice}}",
      reviewer: "Reviewer name",
      submit: "Confirm {{practice}}",
      submitAgain: "Confirm {{practice}} again",
      busy: "Confirming\u2026",
      done: "Confirmed {{practice}}.",
      unsaved: "Save or reload your edits before confirming: a confirmation binds to the documents on disk.",
      stale: "Stale: a cited document changed since {{reviewer}} confirmed this on {{date}}. It gives no credit. Review the evidence and confirm again.",
      credited: "Confirmed by {{reviewer}} on {{date}}. It counts toward the score.",
      pending: "Confirmed by {{reviewer}} on {{date}}. No credit yet: another practice in its dimension has no signal.",
      list: "Confirmations ({{count}})",
      error: {
        unknownPractice: "That practice is not in the catalog.",
        noEvidence: "Select at least one line you reviewed.",
        tooMuchEvidence: "Select at most {{lines}} lines.",
        missingLine: "A cited line no longer exists. Refresh the workspace.",
        noReviewer: "Enter a reviewer name of up to {{characters}} characters, on one line."
      },
      confirmedTag: "confirmed",
      staleTag: "stale"
    },
    hint: {
      about: "More information: {{title}}"
    },
    limit: {
      refused: {
        workspaceFiles: "This folder has too many files to list. Start SpecTorque in a git repository or in a smaller folder.",
        documentSize: "The document exceeds {{size}} MB. Split it and try again.",
        analysis: "There are more than {{files}} documents, or one exceeds {{size}} MB. Reduce the selection.",
        replacement: "The replacement exceeds {{characters}} characters. Shorten it.",
        requestSize: "The documents exceed {{size}} MB in one operation. Open one feature at a time.",
        githubFiles: "The repository has more than {{files}} specification documents. Paste the URL of one feature folder.",
        githubSize: "A document in the repository exceeds {{size}} MB. Paste the URL of a folder without it.",
        githubTree: "The repository is too large for GitHub to list whole. Import a local folder instead.",
        githubRate: "GitHub accepts no more requests for now. Try again later or import local files."
      },
      title: {
        read: "Limits of one read",
        list: "Limit of this list",
        selection: "Up to {{items}} items per read",
        requests: "Request limit",
        connections: "Up to {{connections}} open connections",
        documents: "Up to {{files}} documents at once",
        fileSize: "Up to {{size}} MB per file",
        entries: "Up to {{entries}} files",
        folderSize: "Up to {{total}} MB per folder",
        depth: "Up to {{depth}} folder levels",
        scope: "Limits of a scope",
        archive: "Up to {{size}} MB per export",
        lines: "Up to {{lines}} lines per confirmation",
        name: "Up to {{characters}} characters",
        snapshot: "Up to {{size}} MB per snapshot",
        request: "Up to {{size}} MB per operation",
        repository: "Limit for public repositories",
        history: "Last {{reports}} analyses"
      },
      why: {
        allCards: "Cards are read in the order of the Project until {{cards}} cards or {{size}} MB is reached. If some do not fit, the summary says how many. To read them, split the Project or archive the cards you do not need.",
        openCards: "Open cards are read in the order of the Project until {{cards}} cards or {{size}} MB is reached. If some do not fit, the summary says how many. To read them, split the Project.",
        projects: "GitHub is asked for the {{projects}} Projects updated most recently, and closed ones are not shown. To read another one, use its number to prepare a command under Sources, in \u201CInspect a Lifecycle snapshot\u201D.",
        scopeList: "Each list shows up to {{options}} entries. Names that SpecTorque cannot read are left out too. To read another scope, enter it to prepare a command under Sources, in \u201CInspect a Lifecycle snapshot\u201D.",
        itemList: "The list shows up to {{options}} items, or fewer if the provider leaves some out. The others can still be read: add their IDs by hand, up to {{items}} items in all.",
        selection: "A capture holds up to {{items}} items. Read these first, then select the others and read them in another capture.",
        providerRequests: "The provider sets this limit, and other tools that use the same account may use it up too. SpecTorque does not retry on its own.",
        connections: "Each connection keeps a credential in memory, so this local server holds up to {{connections}}. Each one closes after {{minutes}} minutes. Other tabs count too.",
        documents: "SpecTorque reads up to {{files}} documents at once so that the analysis stays fast. Work with one feature, or with a smaller folder.",
        fileSize: "A longer document is not cut, because a partial analysis would be misleading. Split it into several files.",
        entries: "The browser hands over every file in the folder, also those that are not read, such as dependencies. Choose the folder that holds the specs.",
        workspaceFiles: "Up to {{entries}} files are listed. In a git repository, ignored files such as dependencies do not count.",
        folderSize: "It is the total of the specification and planning files. The other files in the folder do not count.",
        scope: "One read holds up to {{files}} documents, and planning up to {{total}} MB. The detail in the message says which limit was reached.",
        depth: "Folders nested deeper than {{depth}} levels are not read. Start SpecTorque in a folder closer to the specs.",
        archive: "The ZIP is built in memory, so its documents can hold up to {{size}} MB in all.",
        lines: "A confirmation says that a person has read each cited line. Choose the lines that best support it.",
        name: "The name is saved with the confirmation in a text file and shown in the report, so it has to fit on one line.",
        snapshot: "Captures made by SpecTorque already stay within {{size}} MB. Capture fewer items and import the new file.",
        replacement: "A proposal changes one line of the document. Split a longer text into several requirements.",
        request: "The Workbench sends the open documents to the local server on this computer, up to {{size}} MB each time.",
        repositoryFiles: "Each document is a separate request, and GitHub allows few without a token. A folder URL reads only what is in it.",
        repositoryTree: "GitHub returned an incomplete list of files. SpecTorque does not analyze it, because documents could be missing without notice.",
        repositoryRequests: "Public repositories are read without a token, and GitHub limits those requests by network address. Local files do not use them.",
        history: "Reports live in the memory of this tab and close with it. Export a report to keep it."
      }
    }
  },
  dimension: {
    E1: "Unambiguity",
    E2: "Singularity",
    E3: "Verifiability",
    P1: "Dependency control",
    P2: "Completeness",
    I1: "Conformance",
    I2: "Consistency",
    I3: "Comprehensibility",
    C1: "Scope discipline",
    C2: "Implementation planning"
  },
  practice: {
    E1: {
      "1": "Explicit clarification-seeking",
      "2": "Quantified and measurable requirements",
      "3": "Bounded vocabulary and enumerations",
      "4": "Normative and structural consistency",
      "5": "Scope and verification boundaries"
    },
    E2: {
      "1": "Atomic behavioral statements",
      "2": "Singular architecture and design facts",
      "3": "Isolated risks, assumptions and edge cases",
      "4": "Singular definitions and scenarios",
      "5": "Singular security and privacy properties"
    },
    E3: {
      "1": "Verification criteria and outcomes",
      "2": "Validation methods",
      "3": "Verification coverage",
      "4": "Verification completion and readiness"
    },
    P1: {
      "1": "Declared assumptions and dependencies",
      "2": "Explicit constraints and scope",
      "3": "Requirement-level dependency traceability",
      "4": "Dependency verification and failure handling"
    },
    P2: {
      "1": "Functional and user requirement coverage",
      "2": "Exceptional behavior and scope definition",
      "3": "Operational and quality constraints",
      "4": "Dependency and delivery planning",
      "5": "Completeness management"
    },
    I1: {
      "1": "Standardized document structure",
      "2": "Stable unique requirement identifiers",
      "3": "Explicit template declaration"
    },
    I2: {
      "1": "Shared terminology",
      "2": "Uniform identifiers and notation",
      "3": "Cross-artifact alignment",
      "4": "Consistent organization"
    },
    I3: {
      "1": "Structured document organization",
      "2": "Cross-document navigation",
      "3": "Comprehension support"
    },
    C1: {
      "1": "Behavioral product specification",
      "2": "Separation of product and project concerns",
      "3": "Traceable transition to implementation"
    },
    C2: {
      "1": "Technical context and foundations",
      "2": "Task organization",
      "3": "Requirements-to-implementation traceability",
      "4": "Data models and evolution"
    }
  },
  status: {
    supported: "supported",
    partial: "partial",
    missing: "missing",
    unknown: "unknown",
    not_applicable: "not applicable"
  },
  role: {
    spec: "spec",
    plan: "plan",
    tasks: "tasks",
    instructions: "instructions",
    context: "context"
  },
  finding: {
    E1: {
      "2": {
        "unbounded-wording": {
          message: "Unbounded wording: \u201C{{term}}\u201D.",
          suggestion: "Specify observable behavior and its conditions. Ask for any missing limit."
        }
      },
      "3": {
        "pronoun-subject": {
          message: "The subject depends on a pronoun.",
          suggestion: "Name the responsible actor or component."
        }
      }
    },
    I1: {
      "2": {
        "missing-identifier": {
          message: "Requirement has no stable identifier.",
          suggestion: "Assign a stable requirement ID and reference it from tasks."
        },
        "duplicate-identifier": {
          message: "Duplicate requirement identifier {{id}}.",
          suggestion: "Give distinct obligations distinct IDs within this feature."
        }
      }
    },
    E2: {
      "1": {
        "compound-obligation": {
          message: "This statement may contain independent obligations.",
          suggestion: "Check whether the obligations can fail independently; split them if so."
        }
      }
    },
    I2: {
      "3": {
        "undefined-reference": {
          message: "Reference {{id}} has no definition in the supplied specs.",
          suggestion: "Correct the reference or include the defining specification."
        },
        "defined-outside-scope": {
          message: "Reference {{id}} has no definition in this scope; it is defined outside it, at {{path}}:{{line}}.",
          suggestion: "If that is the requirement meant, include its specification in the scope or qualify the reference; otherwise correct the reference."
        },
        "opposite-obligations": {
          message: "Opposite obligations describe the same behavior.",
          suggestion: "Resolve the conflict with {{path}}:{{line}}."
        }
      }
    },
    P2: {
      "5": {
        "open-decision": {
          message: "Unresolved product decision",
          suggestion: "Record the explicit product decision. Use the source editor to enter new approved values."
        }
      }
    }
  },
  reason: {
    "not-applicable": "{{reason}}",
    "select-one-feature": "Select one feature to assess companion-document completeness and cross-artifact consistency.",
    "missing-roles": "Not assessed: supply {{roles}} artifacts.",
    "check-satisfied": "The deterministic check is satisfied; semantic review may still find gaps.",
    "signals-found": "Textual signals found. Presence does not establish completeness or correctness.",
    "no-evidence": "No evidence found by this check in the supplied artifacts.",
    "unrecognized-requirements": "Identifiers in no recognized form (FR, NFR, REQ, R, RF or RNF and a number) on requirement lines or headings: {{count}} (up to five shown: {{ids}}). Whether tasks reach them cannot be established; if they are requirements, use one of those forms.",
    "uncited-success-criteria": "Success criteria with a normative modal that no task cites: {{count}} (up to five shown: {{ids}}). Cite them in the tasks that meet or verify them."
  },
  fix: {
    E1: {
      "1": "Record unresolved decisions as specific questions, or explicitly state that none remain.",
      "2": "State the measurable outcome and operating conditions; ask for unknown values.",
      "3": "Define domain terms and enumerate supported values.",
      "4": "Use intentional MUST, SHOULD or MAY wording consistently; preserve the chosen obligation.",
      "5": "State explicit exclusions and the boundaries of verification."
    },
    E2: {
      "1": "Split independent obligations while keeping conditions of the same obligation together.",
      "2": "Record each design fact as a separate statement in the plan.",
      "3": "Give each risk, assumption or edge case its own entry.",
      "4": "Define one behavior per scenario and one concept per definition.",
      "5": "State applicable security and privacy obligations as separate, testable requirements."
    },
    E3: {
      "1": "Connect each requirement to observable acceptance criteria.",
      "2": "Describe an executable or manual method for checking each outcome.",
      "3": "Cover normal, exceptional and boundary scenarios.",
      "4": "State what evidence is required to consider verification complete."
    },
    P1: {
      "1": "Declare dependencies and assumptions, including an explicit absence where applicable.",
      "2": "Document constraints that affect feasible solutions.",
      "3": "Link each dependency or risk to the requirement or task it affects.",
      "4": "State how dependencies are checked and what happens when they fail."
    },
    P2: {
      "1": "Identify intended actors, capabilities and scope; completeness still needs domain review.",
      "2": "Describe relevant invalid input, failures, empty states and exclusions.",
      "3": "Describe applicable operational and non-functional expectations.",
      "4": "Describe a delivery order and its prerequisites.",
      "5": "Track unanswered questions until a decision and owner are recorded."
    },
    I1: {
      "1": "Organize documents by purpose using recognizable headings.",
      "2": "Give each requirement a stable, unique identifier.",
      "3": "Declare the document convention and validate it."
    },
    I2: {
      "1": "Use a shared glossary and consistent domain names.",
      "2": "Keep identifier syntax and references consistent.",
      "3": "Reference requirement identifiers from plans and tasks, then inspect semantic agreement.",
      "4": "Use a predictable organization across related artifacts."
    },
    I3: {
      "1": "Group information in navigable sections with meaningful headings.",
      "2": "Link related specifications, plans and tasks.",
      "3": "Explain the product purpose and include a concrete example."
    },
    C1: {
      "1": "State required behavior from the user or system perspective.",
      "2": "Keep behavior identifiable and place implementation choices in supporting artifacts.",
      "3": "Connect tasks to the requirements they implement."
    },
    C2: {
      "1": "Document the technical context and required compatibility in the plan.",
      "2": "Break delivery into individually checkable tasks.",
      "3": "Record the requirement IDs served by each task; links alone do not prove implementation.",
      "4": "Describe relevant data or interface contracts and evolution requirements."
    }
  },
  planning: {
    header: "Document status \xB7 Checkboxes do not verify implementation.",
    partialScope: "Partial scope. References outside it may be unavailable.",
    empty: "No items in scope.",
    checked: "Checked {{checked}}",
    needsRefinement: "Needs refinement",
    human: "Human intervention requested",
    ordering: "Ordering reflects declared links. Parallel work requires human review.",
    level: "Document dependency level {{level}} \xB7 {{units}}",
    impactSince: "Potential impact since {{commit}}",
    artifact: {
      done: "present",
      ready: "pending",
      blocked: "blocked",
      skipped: "skipped"
    },
    label: {
      "resolve-dependency": "review dependencies",
      clarify: "clarify the decision",
      refine: "refine the definition",
      reconcile: "reconcile the sources",
      "review-evidence": "review the evidence",
      blocked: "blocked",
      review: "review",
      unknown: "undetermined",
      "prerequisites-recorded": "prerequisites recorded",
      requires: "depends on",
      "replaced-by": "replaced by",
      replaces: "replaces",
      upstream: "upstream",
      downstream: "downstream",
      covers: "covers",
      artifact: "artifact",
      invalid: "invalid format",
      "unrecognized-roadmap": "unknown roadmap format",
      duplicate: "duplicate identifier",
      unresolved: "reference not resolved in scope",
      "ambiguous-path": "ambiguous path: read from the root",
      conflict: "contradictory states",
      "open-tasks": "final status with open tasks",
      "requires-cycle": "dependency cycle",
      "replaces-cycle": "replacement cycle",
      "inconsistent-dependency": "prerequisite pending",
      "review-replacement": "review the replacement",
      decision: "pending decision",
      question: "open question",
      drift: "sources disagree",
      "snapshot-only": "no observed events",
      "missing-definition": "no definition",
      "legacy-bmad": "earlier BMAD, Markdown only",
      "custom-schema": "unvalidated schema",
      "not-observed": "artifact not observed",
      "shared-artifact": "one document matches several rules",
      "issue-not-observed": "issue not in the export",
      "issue-open": "issue still open",
      "issue-closed": "issue already closed"
    }
  },
  report: {
    title: "SpecTorque report: {{name}}",
    revision: "Revision: `{{id}}`",
    versions: "Engine: {{engine}} \xB7 Rubric: {{rubric}}",
    translated: "Translated report. The canonical record is the JSON assessment (`spectorque analyze --json`), in English.",
    scoreIncomplete: "Score: incomplete ({{assessed}}/10 dimensions assessed)",
    score: "Score: {{score}}/{{maximum}} \xB7 highest reachable for this scope: {{reachable}}",
    disclaimer: "This is an evidence-based heuristic, not an EPIC author score, ISO certification or a prediction of software correctness. Most practices reach partial at most, so the highest reachable total is below {{maximum}} and depends on which practices apply.",
    dimensions: "Dimensions",
    practices: "Practices",
    findings: "Findings",
    decisions: "Open decisions (recognized markers)",
    notAssessed: "not assessed",
    next: "Next: {{suggestion}}",
    noDecisions: "No recognized decision markers. Only lines of specifications, plans and tasks marked NEEDS CLARIFICATION or PENDIENTE DE ACLARAR, or matching the markers and headings in .spectorque.json (specs.decisions), are counted; decisions written another way are not, so this does not establish that none are open.",
    status: {
      supported: "supported",
      partial: "partial",
      missing: "missing",
      unknown: "unknown",
      not_applicable: "not_applicable"
    },
    severity: {
      error: "error",
      warning: "warning",
      info: "info"
    },
    scoreCredit: "Score: {{score}}/{{maximum}} (automatic {{automatic}} \xB7 +{{confirmed}} confirmed) \xB7 highest automatic reachable for this scope: {{reachable}}",
    confirmations: "Confirmations",
    confirmationsIntro: "A person confirmed these practices against the artifact hashes below. A stale confirmation gives no credit; confirm it again after reviewing the change.",
    revisionOf: "revision `{{id}}`"
  },
  presentation: {
    disclaimer: "Heuristic evidence, not a correctness certificate.",
    labels: {
      selectScope: "Select scope",
      selectFinding: "Select finding",
      allDocuments: "All documents",
      changed: "Changed on this branch",
      folder: "Folder \xB7 ",
      other: "Other \xB7 ",
      reviewChange: "Review change",
      applyChange: "Apply reviewed change",
      rejectProposal: "Reject proposal",
      filterFeatures: "Filter features\u2026",
      backToFindings: "Back to findings",
      done: "Done",
      applyToFile: "Apply to file",
      keepUnchanged: "Keep unchanged",
      allFindings: "All findings"
    },
    replacement: "Proposed replacement for line {{line}}",
    incomplete: "Incomplete assessment",
    score: "{{score}}/{{maximum}} (highest reachable {{reachable}})",
    findings_one: "{{count}} finding",
    findings_other: "{{count}} findings",
    decisions_one: "{{count}} recognized decision marker",
    decisions_other: "{{count}} recognized decision markers",
    engine: "engine {{version}}",
    findingHeading: "Finding {{n}} of {{total}} \xB7 {{practice}} \xB7 {{severity}}",
    evidence: "Evidence: \xAB{{text}}\xBB",
    fix: "Fix: {{suggestion}}",
    workbench: "Workbench: {{url}}",
    workbenchOpensOn: "Workbench: {{url}} \u2014 opens on {{scope}}",
    notAssessed: "not assessed",
    segment: {
      signal: "signal",
      verified: "verified",
      missing: "missing",
      confirmed: "confirmed"
    },
    segments: "signal {{signal}} \xB7 verified {{verified}} \xB7 missing {{missing}}",
    allUnavailable: "All documents is unavailable: this work tree has {{total}} documents, more than {{limit}} analyzed at once.",
    featureMatches: "{{shown}} of {{total}} features match \xAB{{filter}}\xBB",
    lastFinding: "last: {{finding}}",
    applyTo: "Apply this change to {{location}}?",
    currentLine: "Current line {{line}}: {{text}}",
    findingFilter: "Filter findings ({{shown}} of {{total}})",
    byPractice: "Practice {{practice}} ({{count}})",
    bySeverity: "Severity {{severity}} ({{count}})",
    byFile: "File {{path}} ({{count}})",
    creditScore: "{{score}}/{{maximum}} (automatic {{automatic}} \xB7 +{{confirmed}} confirmed \xB7 highest automatic reachable {{reachable}})",
    segmentsConfirmed: "signal {{signal}} \xB7 verified {{verified}} \xB7 confirmed {{confirmed}} \xB7 missing {{missing}}",
    confirmations: {
      heading: "Confirmations",
      record: "{{practice}} \xB7 {{state}} \xB7 {{reviewer}} \xB7 {{date}} \xB7 revision {{revision}}",
      problem: "Confirmations not applied: {{reason}}",
      state: {
        credited: "confirmed, credited",
        pending: "confirmed, no credit yet",
        stale: "stale: a cited document changed, confirm again"
      }
    }
  },
  builder: {
    heading: {
      purpose: "Purpose",
      actors: "Actors",
      requirements: "Requirements",
      acceptance: "Acceptance criteria",
      outOfScope: "Out of scope",
      exceptional: "Exceptional behavior",
      security: "Security and privacy",
      openQuestions: "Open questions",
      technicalContext: "Technical context",
      dependencies: "Dependencies",
      delivery: "Delivery",
      dataModel: "Data model",
      definitionOfDone: "Definition of done",
      verification: "Verification method"
    },
    title: {
      plan: "Plan",
      tasks: "Tasks"
    },
    link: {
      specification: "Specification",
      tasks: "Tasks",
      plan: "Plan"
    },
    prompt: {
      actors: "Who uses the system?",
      success: "What observable outcome verifies each requirement?",
      exclusions: "What is explicitly excluded?",
      failures: "What happens on failure and invalid input?",
      privacy: "Which data and security obligations apply?",
      dependencies: "Which dependencies and assumptions must hold?",
      architecture: "Choose architecture and technical constraints.",
      dataModel: "Define applicable data contracts.",
      verification: "Provide commands or manual checks."
    },
    noOpenQuestions: "No unresolved decisions declared. Confirm with the product owner.",
    implement: "Implement and verify",
    done: "Each requirement has verification evidence and decisions affecting the work are resolved.",
    unresolved: {
      acceptance: "Acceptance outcomes",
      exclusions: "Scope exclusions",
      dependencies: "Dependencies",
      failures: "Failure behavior",
      privacy: "Security and privacy applicability"
    },
    missingAnswers: "Provide a name, purpose and at least one behavior.",
    template: "Template prompt",
    questionsAbove: "Open questions are marked in the sections above.",
    unknownFeature: "Unknown feature: {{feature}}.",
    unsupportedLayout: "This draft cannot follow {{feature}}: only Spec Kit and generic folders are supported.",
    outputExists: "{{folder}} already holds documents; choose another name."
  },
  clarify: {
    reason: {
      "named-option": "The highlighted word names an option in this requirement.",
      unsupported: "The cited wording does not identify a decision precisely enough to ask a grounded question.",
      "already-specified": "The cited evidence already specifies this decision.",
      "conflicting-evidence": "The cited sources give different values for the same decision. Review them together.",
      "ambiguous-reference": "More than one active requirement defines this identifier in the same feature.",
      "owner-unavailable": "The linked evidence says the decision owner is unavailable or pending.",
      open: "The cited evidence leaves this decision open."
    },
    question: {
      "bound-and-measurement": "What maximum elapsed time applies here, and which events start and end its measurement?",
      bound: "What maximum elapsed time applies under the cited measurement conditions?",
      measurement: "Which events start and end the elapsed-time measurement?",
      "bound-and-start": "What maximum elapsed time applies, and which event starts its measurement?",
      "bound-and-end": "What maximum elapsed time applies, and which event ends its measurement?",
      "measurement-start": "Which event starts the elapsed-time measurement?",
      "measurement-end": "Which event ends the elapsed-time measurement?",
      trigger: "What event or condition should trigger the removal described here?",
      behavior: "What observable behavior would count as adapting under the stated conditions?",
      criterion: "What observable criterion would establish that this action is easy enough?",
      disappearance: "What event or condition should make it disappear?"
    }
  },
  preservation: {
    singleLine: "A proposal must replace a single line.",
    empty: "A replacement cannot be empty.",
    quantityAdded: "Changed quantities require an explicit product decision; preserve existing quantities: {{token}} was added.",
    quantityRemoved: "Changed quantities require an explicit product decision; preserve existing quantities: {{token}} was removed.",
    quantityRepeated: "Changed quantities require an explicit product decision; preserve existing quantities: {{token}} was repeated in \u201C{{clause}}\u201D.",
    labelRemoved: "Changed labels require an explicit product decision; preserve existing labels: {{token}} was removed.",
    obligationAdded: "Changed obligation: preserve normative wording; {{token}} was added.",
    obligationRemoved: "Changed obligation: preserve normative wording; {{token}} was removed.",
    obligationRepeated: "Changed obligation: preserve normative wording; \u201C{{clause}}\u201D adds a new {{token}} statement.",
    identifierAdded: "Preserve existing identifiers: {{token}} was added.",
    identifierRemoved: "Preserve existing identifiers: {{token}} was removed.",
    identifierMoved: "Preserve existing identifiers: {{token}} must stay this line's own ID.",
    identifierDuplicate: "Preserve existing identifiers: {{token}} is already defined in this document.",
    negativeChanged: "Preserve negative clauses verbatim (apart from whitespace). Rewording prohibitions or exclusions requires an explicit product decision: \u201C{{clause}}\u201D was changed or removed.",
    negativeAdded: "Preserve negative clauses verbatim (apart from whitespace). Rewording prohibitions or exclusions requires an explicit product decision: \u201C{{clause}}\u201D was added."
  }
};

// src/locales/es.json
var es_default = {
  lifecycle: {
    meaning: {
      heading_one: "Este lote quita o cambia una obligaci\xF3n, cantidad, prohibici\xF3n, identificador o frase entera en {{count}} lugar. No se ha escrito nada.",
      heading_other: "Este lote quita o cambia obligaciones, cantidades, prohibiciones, identificadores o frases enteras en {{count}} lugares. No se ha escrito nada.",
      removed: "Esta frase ya no est\xE1 en el campo.",
      reordered: "Las mismas palabras est\xE1n en otro orden.",
      unread: "SpecTorque no pudo comparar este campo. Compara sus valores completos en el plan.",
      accept: "aceptar {{number}}",
      prompt: 'Para aceptar este cambio, escribe "{{word}}". Cualquier otra respuesta cancela todo el lote:',
      cancelled: "Lote cancelado. No se ha escrito nada."
    },
    connection: {
      sources: "Fuentes",
      changeSource: "Cambiar fuente\u2026",
      activeSource: "Fuente activa",
      availableSources: "Fuentes disponibles",
      resumePrevious: "Retomar la revisi\xF3n anterior",
      currentProject: "Proyecto actual",
      online: "Fuentes en l\xEDnea",
      learn: "Aprende con ejemplos",
      publicHint: "Markdown p\xFAblico \xB7 sin token",
      readOnlyLabel: "Conexi\xF3n de solo lectura",
      refreshOpen: "Actualizar y abrir en Analizar",
      readOpen: "Leer y abrir en Analizar",
      captureItems: "Elementos",
      captureEvidence: "Evidencia de la captura",
      openExample: "Abrir un ejemplo",
      emptyRepository: "Todav\xEDa no hay specs en este repositorio",
      empty: "La captura no contiene elementos visibles en el \xE1mbito seleccionado.",
      pagination: "La captura alcanz\xF3 un l\xEDmite de paginaci\xF3n de GitHub. Pueden faltar tarjetas o campos.",
      sizeLimited: "La captura ha alcanzado el l\xEDmite de 1 MB. Contiene las primeras {{kept}} tarjetas de {{total}}. El resto no se incluye.",
      sizeLimitedSelection: "La captura ha alcanzado el l\xEDmite de 1 MB. Contiene {{kept}} de los {{total}} elementos que se pudieron leer. Selecciona menos elementos para leer el resto.",
      publicGitHub: "Repositorio de GitHub",
      files: "Archivos Markdown o carpeta",
      repository: "Repositorio local",
      readOnly: "Conexi\xF3n de solo lectura. Las peticiones se realizan al conectar, elegir un \xE1mbito o leer.",
      scope: "\xC1mbito",
      organization: "Organizaci\xF3n de Azure DevOps",
      site: "Sitio de Jira",
      project: "Proyecto",
      area: "Ruta de \xE1rea",
      criteria: "Campo de criterios de aceptaci\xF3n",
      ids: "IDs de elementos, separados por comas",
      authentication: "Tipo de credencial",
      entra: "Token de acceso de Microsoft Entra",
      pat: "Token de acceso personal de Azure",
      email: "Correo de la cuenta de Jira",
      token: "Token de acceso",
      connect: "Conectar",
      connecting: "Comprobando la credencial\u2026",
      reading: "Leyendo los elementos seleccionados\u2026",
      disconnect: "Desconectar",
      cancel: "Cancelar conexi\xF3n",
      invalid: "El proveedor no pudo verificar este \xE1mbito. El\xEDgelo de nuevo o comprueba los identificadores.",
      denied: "No se pudo conectar: el proveedor no dio la respuesta esperada. Comprueba el token, sus permisos y la organizaci\xF3n o el sitio si lo indicaste.",
      tokenRejected: "El proveedor rechaz\xF3 el token. C\xF3pialo de nuevo entero y comprueba que no ha caducado ni se ha revocado.",
      tokenRejectedAzure: "Azure DevOps rechaz\xF3 el token. C\xF3pialo de nuevo entero y comprueba que no ha caducado, que es de esta organizaci\xF3n, que coincide con el tipo de credencial y que tiene los permisos m\xEDnimos.",
      tokenRejectedJira: "Atlassian rechaz\xF3 la credencial. Copia de nuevo el token entero y comprueba el sitio, el correo de la cuenta, el tipo de credencial y los permisos. Un token nuevo puede tardar un minuto en funcionar.",
      tokenForbidden: "El proveedor deneg\xF3 el acceso. Al token le falta un permiso o tu cuenta no tiene acceso. Compara el token con los permisos m\xEDnimos.",
      rate: "El proveedor alcanz\xF3 su l\xEDmite de peticiones. Vuelve a intentarlo cuando se restablezca.",
      expired: "La sesi\xF3n termin\xF3. Vuelve a conectar para continuar; tus elecciones se conservan.",
      changed: "El proyecto cambi\xF3 en el proveedor. Verifica el \xE1mbito y vuelve a conectar.",
      limit: "El Workbench alcanz\xF3 su l\xEDmite de conexiones. Desconecta otra sesi\xF3n o espera a que caduque.",
      busy: "Ya hay una lectura en curso.",
      unavailable: "No se pudo completar la conexi\xF3n con el proveedor. Vuelve a intentarlo.",
      stepCredential: "Autenticar",
      stepScope: "Elegir el \xE1mbito",
      stepItems: "Seleccionar elementos",
      stepRead: "Leer",
      steps: "Pasos de la conexi\xF3n",
      stepDone: "hecho",
      organizationHint: "Nombre o URL, como dev.azure.com/contoso.",
      siteHint: "Nombre o URL, como contoso.atlassian.net.",
      tokenHelp: "\xBFNecesitas un token?",
      createToken: "Crear token en {{provider}}",
      newTab: "se abre en una pesta\xF1a nueva",
      needOrganization: "Escribe la organizaci\xF3n para abrir su p\xE1gina de tokens.",
      permissions: "Permisos m\xEDnimos",
      githubScopes: "Token classic con read:project. A\xF1ade repo solo si el Project contiene issues de repositorios privados. Sin \xE9l, esas tarjetas se capturan como parciales.",
      githubWhy: "Los tokens fine-grained de GitHub no leen Projects personales.",
      azureScopes: "Work Items (Read) y Project and Team (Read), solo para esta organizaci\xF3n.",
      entraCommand: "Con Azure CLI ya autenticado, este comando imprime un token:",
      copy: "Copiar comando",
      copied: "Copiado",
      jiraScopes: "\xC1mbitos read:jira-work y read:jira-user. El token se env\xEDa a api.atlassian.com para este sitio.",
      memory: "El token queda en la memoria de este servidor local un m\xE1ximo de 30 minutos. Se borra al desconectar y al recargar o cerrar esta p\xE1gina.",
      connectedAs: "Conectado como {{account}}",
      expiresIn: "La sesi\xF3n caduca en {{time}}",
      githubProject: "Project personal",
      search: "Escribe para buscar",
      noMatch: "Sin coincidencias",
      criteriaNone: "Este sitio no tiene campos personalizados de p\xE1rrafo. Pregunta a quien administre Jira qu\xE9 campo guarda los criterios de aceptaci\xF3n.",
      suggested: "sugerido",
      loading: "Cargando desde {{provider}}\u2026",
      noProjects: "Esta credencial no ve ning\xFAn proyecto. Comprueba sus permisos.",
      listLimited: "No se muestra todo. A\xF1ade a mano los IDs que falten.",
      filterItems: "Filtrar elementos",
      selectAll: "Seleccionar los mostrados",
      clearSelection: "Quitar la selecci\xF3n",
      selected_one: "{{count}} seleccionado",
      selected_other: "{{count}} seleccionados",
      areaOnly: "Solo se listan los elementos que est\xE1n directamente en esta \xE1rea. Para los de un \xE1rea inferior, elige esa \xE1rea.",
      noItems: "No hay historias ni tareas en este \xE1mbito.",
      unsupportedType: "Este tipo de elemento no se lee.",
      manualIds: "A\xF1adir IDs a mano",
      add: "A\xF1adir",
      allCards: "Se lee el Project completo, hasta {{cards}} tarjetas o {{size}} MB.",
      openOnly: "Solo abiertas",
      openOnlyHint: "Deja fuera las issues y pull requests cerradas. Incluye los borradores.",
      openCards: "Se leen todas las tarjetas abiertas, hasta {{cards}} tarjetas o {{size}} MB.",
      account: "Cuenta",
      items: "Elementos",
      fieldTenant: "No hay organizaci\xF3n ni sitio con este nombre. Usa el nombre o pega su URL.",
      fieldEmail: "Escribe el correo de la cuenta de Atlassian.",
      fieldToken: "Pega el token completo, sin espacios.",
      inUse: "En uso",
      connectedBadge: "Conectada",
      providerConnected: "{{provider}} conectado",
      provenance: "Procedencia",
      provider: "Proveedor",
      capturedAt: "Capturado",
      revision: "Revisi\xF3n",
      fields: "Campos",
      rawEvidence: "Evidencia como texto",
      dependsOn: "Depende de",
      about: {
        repository: "Las specs de la carpeta donde se inici\xF3 este Workbench.",
        folder: "Lee una carpeta de proyecto de este equipo. No se sube nada.",
        files: "Abre archivos Markdown sueltos. No se sube nada.",
        draft: "Pega un borrador y rev\xEDsalo antes de que sea un archivo.",
        snapshot: "Inspecciona sin conexi\xF3n una captura exportada antes.",
        "public-github": "Lee el Markdown de un repositorio p\xFAblico. Sin token.",
        "azure-devops": "Lee historias y tareas de un \xE1rea, con sus descripciones y criterios de aceptaci\xF3n.",
        "jira-cloud": "Lee historias y tareas de un proyecto, con sus descripciones y criterios de aceptaci\xF3n.",
        "github-projects": "Lee las tarjetas e issues de uno de tus Projects personales.",
        examples: "Prueba el Workbench con specs de ejemplo."
      },
      fieldState: "Estado",
      fieldCriteria: "Criterios de aceptaci\xF3n",
      fieldBody: "Descripci\xF3n",
      kind: {
        requirement: "Requisito",
        task: "Tarea",
        decision: "Decisi\xF3n",
        specification: "Especificaci\xF3n"
      },
      retry: "Volver a cargar",
      scoped: "Token con \xE1mbitos (recomendado)",
      classic: "Token sin \xE1mbitos",
      jiraClassicHelp: "Un token sin \xE1mbitos lleva todo el acceso de tu cuenta. Se env\xEDa al propio sitio.",
      refused: "El proveedor rechaz\xF3 esta petici\xF3n. Comprueba los permisos del token para este proyecto.",
      refusedAzure: "El proveedor deneg\xF3 el acceso. El token necesita Work Items (Read) y Project and Team (Read), y tu cuenta necesita acceso a este proyecto. La conexi\xF3n sigue abierta. Para usar otro token, desconecta primero.",
      refusedJira: "El proveedor deneg\xF3 el acceso. Un token con \xE1mbitos necesita read:jira-work y read:jira-user, y tu cuenta necesita acceso a este proyecto. La conexi\xF3n sigue abierta. Para usar otro token, desconecta primero.",
      readProjectMissing: "A este token le falta el permiso read:project, que GitHub exige para leer Projects. Crea uno que lo tenga y vuelve a conectar.",
      reloadItems: "Recargar lista",
      expiresSoon: "La sesi\xF3n termina en menos de dos minutos. Tus elecciones se conservan.",
      scopeLimited: "Aqu\xED no se muestra todo lo que tiene el proveedor.",
      rejected: "El proveedor ya no acepta esta credencial. Vuelve a conectar; tus elecciones se conservan.",
      cut_one: "{{count}} elemento no se ha a\xF1adido: una lectura admite {{items}} como m\xE1ximo.",
      cut_other: "{{count}} elementos no se han a\xF1adido: una lectura admite {{items}} como m\xE1ximo.",
      tooManyIds: "Escribe {{items}} IDs como m\xE1ximo."
    },
    "review-heading": "Revisi\xF3n de redacci\xF3n de los campos asociados",
    "field-reviewed": "texto revisado",
    "field-empty": "sin texto analizable",
    "review-no-fields": "Este tipo de elemento no tiene campos asociados a requisitos o criterios de aceptaci\xF3n.",
    "review-no-findings": "Las comprobaciones no detectaron problemas de redacci\xF3n en el texto revisado.",
    "not-evaluated": {
      line: "Sin evaluar en esta revisi\xF3n: {{list}}",
      quotes_one: "{{count}} cita",
      quotes_other: "{{count}} citas",
      "code-blocks_one": "{{count}} bloque de c\xF3digo",
      "code-blocks_other": "{{count}} bloques de c\xF3digo",
      headings_one: "{{count}} encabezado",
      headings_other: "{{count}} encabezados"
    },
    "review-usage": "--review-fields requiere un --item exacto y un archivo --profile.",
    "profile-invalid": "El archivo no es un perfil de fuente v\xE1lido para Lifecycle.",
    "profile-scope-mismatch": "Las observaciones de Lifecycle deben compartir proveedor, origen, proyecto, modo y \xE1mbito. Para comparar snapshots tambi\xE9n deben coincidir el idioma y el tipo de observaci\xF3n.",
    "profile-heading": "Asociaciones portables",
    "binding-matched": "asociado",
    "binding-ambiguous": "asociaci\xF3n ambigua",
    "binding-missing": "ausente de este \xE1mbito",
    "field-authority": "- {{field}} ({{itemKind}}) \xB7 {{authority}}",
    "local-authority": "autoridad local",
    "external-authority": "autoridad externa",
    "impact-heading": "Impacto potencial respecto a {{revision}}",
    "field-changed": "contenido modificado",
    "revision-changed": "revisi\xF3n modificada",
    "presence-changed": "presencia del campo modificada",
    "item-unavailable": "- No se puede comparar {{item}}.",
    "link-unknown": "- Cobertura desconocida para la dependencia de {{from}} respecto a {{to}}.",
    affected: "- {{item}} puede verse afectado a trav\xE9s de {{via}}.",
    "external-only": "Snapshot externo",
    hybrid: "Snapshot h\xEDbrido",
    dependency: "  Dependencia {{id}}",
    "dependencies-unread": "Sus dependencias no se han le\xEDdo.",
    heading: "Inspeccionar un snapshot de Lifecycle",
    localImport: "El archivo seleccionado se lee en esta sesi\xF3n del navegador.",
    file: "Archivo de snapshot",
    clear: "Quitar snapshot",
    loaded: "Snapshot cargado",
    snapshot: "Snapshot de Lifecycle para el proyecto {{project}} de {{provider}} \xB7 {{origin}}",
    imported: "Observaci\xF3n importada. El acceso al proveedor y su estado actual est\xE1n sin verificar.",
    coverage: "El \xE1mbito {{scope}} tiene cobertura {{coverage}}.",
    captured: "Captura del {{at}} en la revisi\xF3n {{revision}}.",
    synthetic: "Ejemplo sint\xE9tico",
    complete: "completa",
    partial: "parcial",
    observed: "observado en el snapshot",
    absent: "ausente en el snapshot",
    unknown: "desconocida",
    unsupported: "no compatible",
    "snapshot-too-large": "El snapshot supera 1 MB.",
    "capture-too-large": "Los elementos seleccionados superan el l\xEDmite de 1 MB de una captura. Indica menos --ids.",
    "snapshot-invalid": "El archivo no es un snapshot de Lifecycle v\xE1lido.",
    "snapshot-unreadable": "No se pudo leer el snapshot como archivo regular.",
    "item-unknown": "El elemento seleccionado queda fuera del \xE1mbito del snapshot.",
    "snapshot-usage": "Indica un archivo de snapshot local y, si procede, un ID exacto con --item.",
    reading: {
      search: "Buscar en todo el contenido",
      filters: "Filtros",
      shown: "{{shown}} de {{count}}",
      clear: "Quitar filtros",
      summary: "Resumen",
      summaryHint: "Qu\xE9 se ley\xF3 y qu\xE9 falta",
      browse: "Recorrer los elementos",
      list: "Lista",
      previous: "Anterior",
      next: "Siguiente",
      hiddenCard: "Tarjeta sin acceso",
      foundIn: "Coincide en: {{field}}",
      fieldTitle: "T\xEDtulo",
      partOf: "Parte de",
      technical: "Datos t\xE9cnicos",
      missing: "Qu\xE9 falta",
      review: "Para revisar",
      excluded_one: "{{count}} tarjeta que no est\xE1 abierta queda fuera, como elegiste.",
      excluded_other: "{{count}} tarjetas que no est\xE1n abiertas quedan fuera, como elegiste.",
      rawTerms: "Este texto usa los t\xE9rminos del archivo: \xABobservado\xBB es le\xEDdo, \xABausente\xBB es vac\xEDo, \xABdesconocida\xBB es no recibido y \xABparcial\xBB es que falta alg\xFAn dato.",
      type: {
        issue: "Issue",
        draft: "Borrador",
        pullRequest: "Pull request"
      },
      chip: {
        content: "Incompletos",
        hidden: "Sin acceso",
        unread: "No le\xEDdos",
        blank: "Vac\xEDos"
      },
      filter: {
        content: "Contenido no le\xEDdo",
        hidden: "Sin acceso",
        unread: "No le\xEDdos",
        blank: "Sin descripci\xF3n o criterios",
        blankBody: "Sin descripci\xF3n",
        blankCriteria: "Sin criterios"
      },
      mark: {
        content: "Incompleto",
        hidden: "Sin acceso",
        unread: "No le\xEDdo"
      },
      field: {
        observed: "Le\xEDdo",
        absent: "Vac\xEDo",
        unknown: "No recibido",
        unsupported: "No compatible"
      },
      status: {
        complete: "Lectura completa",
        content: "Contenido le\xEDdo",
        incomplete: "Lectura incompleta",
        none: "Nada le\xEDdo"
      },
      headline: {
        items_one: "{{count}} elemento en esta lectura",
        items_other: "{{count}} elementos en esta lectura",
        cards: "{{count}} de {{total}} tarjetas en esta lectura",
        selected: "{{count}} de {{total}} seleccionados en esta lectura"
      },
      itemHidden: "El proveedor no entreg\xF3 el contenido de esta tarjeta.",
      itemMissing: "Sin leer: {{fields}}.",
      itemExtra: "Su texto est\xE1 le\xEDdo. No incluye todos sus datos adicionales.",
      itemBlank: "En el origen, la descripci\xF3n o los criterios est\xE1n vac\xEDos.",
      itemBlankBody: "En el origen, la descripci\xF3n est\xE1 vac\xEDa.",
      itemBlankCriteria: "En el origen, los criterios est\xE1n vac\xEDos.",
      gap: {
        size_one: "{{count}} no cabe en {{size}} MB",
        size_other: "{{count}} no caben en {{size}} MB",
        cards_one: "{{count}} supera el m\xE1ximo de {{limit}} tarjetas",
        cards_other: "{{count}} superan el m\xE1ximo de {{limit}} tarjetas",
        returned_one: "{{count}} seleccionado no lleg\xF3",
        returned_other: "{{count}} seleccionados no llegaron",
        hidden_one: "{{count}} tarjeta sin acceso",
        hidden_other: "{{count}} tarjetas sin acceso",
        hiddenRepo_one: "{{count}} tarjeta sin acceso (token sin repo)",
        hiddenRepo_other: "{{count}} tarjetas sin acceso (token sin repo)",
        content_one: "{{count}} con contenido no le\xEDdo",
        content_other: "{{count}} con contenido no le\xEDdo",
        unread_one: "{{count}} elemento no le\xEDdo",
        unread_other: "{{count}} elementos no le\xEDdos",
        fields: "Campos de las tarjetas con m\xE1s datos",
        other: "La fuente no devolvi\xF3 todo",
        extra_one: "Datos adicionales de {{count}} elemento",
        extra_other: "Datos adicionales de {{count}} elementos",
        blank_one: "{{count}} sin descripci\xF3n o criterios",
        blank_other: "{{count}} sin descripci\xF3n o criterios",
        blankBody_one: "{{count}} sin descripci\xF3n",
        blankBody_other: "{{count}} sin descripci\xF3n",
        blankCriteria_one: "{{count}} sin criterios",
        blankCriteria_other: "{{count}} sin criterios"
      },
      title: {
        size: "L\xEDmite de {{size}} MB por lectura",
        cards: "M\xE1ximo de {{limit}} tarjetas",
        fields: "Campos por tarjeta",
        returned: "Seleccionados que no llegaron",
        extra: "Datos adicionales no incluidos",
        fieldStates: "Qu\xE9 significa cada etiqueta"
      },
      why: {
        complete: "Se leyeron todos los elementos y campos de este \xE1mbito.",
        content: "El texto de todos los elementos de la lista est\xE1 le\xEDdo. Faltan otros datos del proveedor, y la lectura no registra cu\xE1les.",
        incomplete: "Faltan elementos o parte de su contenido. El resumen indica qu\xE9 falta. SpecTorque nunca rellena lo que no pudo leer.",
        none: "No se pudo leer nada de este \xE1mbito.",
        sizeProject: "Una lectura guarda como m\xE1ximo {{size}} MB. Se incluyen las primeras tarjetas del Project que caben. Para hacer sitio, lee solo las abiertas, divide el Project o archiva las que no necesites.",
        sizeOpen: "Una lectura guarda como m\xE1ximo {{size}} MB. Se incluyen las primeras tarjetas abiertas del Project que caben. Para leer las dem\xE1s, divide el Project.",
        sizeSelection: "Una lectura guarda como m\xE1ximo {{size}} MB. Selecciona menos elementos y lee los dem\xE1s aparte.",
        cards: "Se leen como m\xE1ximo {{limit}} tarjetas de cada Project, en su orden. Para hacer sitio, lee solo las abiertas o divide el Project.",
        cardsOpen: "Se leen como m\xE1ximo {{limit}} tarjetas abiertas de cada Project, en su orden. Para leer las dem\xE1s, divide el Project.",
        fields: "De cada tarjeta se lee un m\xE1ximo de campos del Project. Alguna tiene m\xE1s. La lectura no registra cu\xE1l.",
        returned: "El proveedor no los devolvi\xF3, est\xE1n fuera del \xE1mbito elegido o su tipo no es compatible. Comprueba sus IDs y tus permisos.",
        hidden: "El proveedor no entreg\xF3 su contenido. Suele ocurrir cuando el token no tiene permiso para ver el repositorio de la tarjeta.",
        hiddenRepo: "GitHub solo muestra el contenido de los repositorios privados a los tokens con el permiso repo, y este no lo tiene. Puede ser la causa: si tu cuenta puede ver el repositorio de la tarjeta, conecta con un token que tenga read:project y repo.",
        missing: "Alg\xFAn campo no lleg\xF3 del proveedor, supera el tama\xF1o admitido o tiene un formato que no se puede leer. Cada elemento indica cu\xE1l.",
        other: "Algunos elementos o datos no estaban disponibles. La lectura no registra cu\xE1les.",
        extra: "Su texto est\xE1 le\xEDdo. El proveedor guarda adem\xE1s otros datos, como etiquetas, hitos o jerarqu\xEDa, que la lectura no incluye del todo.",
        blank: "El campo existe en el origen, pero est\xE1 vac\xEDo. No es un fallo de lectura.",
        fieldStates: "Le\xEDdo: el texto original est\xE1 guardado aqu\xED. Vac\xEDo: en el origen no hay texto. No recibido: el proveedor no lo envi\xF3. No compatible: es demasiado largo o su formato no se puede leer."
      }
    }
  },
  ui: {
    common: {
      findings_one: "{{count}} hallazgo",
      findings_other: "{{count}} hallazgos",
      allDocuments: "Todos los documentos",
      artifacts: "Documentos",
      sourceText: "Texto del documento",
      workspace: "Proyecto",
      operationFailed: "La operaci\xF3n fall\xF3."
    },
    language: {
      switch: "Cambiar a ingl\xE9s",
      other: "Ingl\xE9s"
    },
    panels: {
      expand: "Expandir {{name}}",
      collapse: "Contraer {{name}}",
      resize: "Cambiar el ancho de {{name}}"
    },
    radar: {
      label: "Gr\xE1fico de dimensiones EPIC. Las dimensiones desconocidas no tienen marcador."
    },
    planning: {
      title: "Planificaci\xF3n",
      separate: "Lee tus archivos de planificaci\xF3n. No cambia la puntuaci\xF3n EPIC ni el informe descargado.",
      disk: "Lectura desde disco. El impacto se compara con la base del servidor o HEAD.",
      memory: "Abre un proyecto local para comparar cambios.",
      status: "Estado",
      roadmap: "Hoja de ruta",
      impact: "Impacto",
      views: "Vistas de planificaci\xF3n",
      open: "Abrir {{path}}, citado en la l\xEDnea {{line}}",
      revisionMismatch: "La cita corresponde a otra revisi\xF3n. Actualiza el proyecto para abrirla.",
      statusPurpose: "Consulta qu\xE9 necesita revisi\xF3n en cada elemento.",
      roadmapPurpose: "Consulta qu\xE9 va primero seg\xFAn las dependencias declaradas.",
      impactPurpose: "Consulta a qu\xE9 puede afectar un cambio.",
      next: "Siguiente paso: {{action}}",
      dependencyOrder: "Orden seg\xFAn las dependencias declaradas",
      noDependencies: "Estos documentos no declaran dependencias entre elementos.",
      noOrder: "No hay un orden de dependencias para los elementos de esta vista. Revisa la evidencia de abajo.",
      loading: "Leyendo el informe\u2026",
      loaded_one: "{{view}}: {{count}} elemento le\xEDdo.",
      loaded_other: "{{view}}: {{count}} elementos le\xEDdos."
    },
    app: {
      title: "Banco de trabajo de especificaciones",
      connected: "Proyecto local conectado",
      browserEngine: "Motor en el navegador",
      mainNavigation: "Navegaci\xF3n principal",
      tabAnalyze: "Analizar",
      tabBuild: "Crear una spec",
      tabHistory: "Evoluci\xF3n",
      tabConnect: "Conectar agentes",
      versions: "Motor {{engine}} \xB7 R\xFAbrica {{rubric}}",
      heuristic: "Heur\xEDstica EPIC",
      rubric: "R\xFAbrica {{version}}",
      incomplete: "Incompleta",
      dismiss: "Cerrar",
      analyzing: "Analizando documentos\u2026",
      confirmDiscardLoad: "\xBFCargar otros documentos y descartar el trabajo sin guardar? Se perder\xE1n tus cambios y sus pasos para deshacer. Cancela para volver y exportarlos.",
      confirmDiscardProposal: "\xBFDescartar el texto propuesto sin aceptar?",
      loaded: "Documentos cargados.",
      localWorkTree: "Proyecto local",
      chooseFeature: "A\xFAn no hay documentos cargados. Este proyecto tiene demasiados documentos para leerlos a la vez: elige una funcionalidad en Documentos para evaluarla.",
      scopeUpdated: "Alcance actualizado.",
      sourceNotLoaded: "El documento no est\xE1 cargado.",
      changedOnDisk: "El archivo cambi\xF3 en el disco. Actualiza el proyecto de forma expl\xEDcita para revisarlo.",
      changedReviewAgain: "Los documentos activos cambiaron. Vuelve a revisar la propuesta.",
      changedReload: "Los documentos activos cambiaron. Actualiza el proyecto de forma expl\xEDcita.",
      savedReload: "Los archivos se guardaron. Actualiza el proyecto de forma expl\xEDcita.",
      accepted: "Cambio aceptado y an\xE1lisis actualizado.",
      undone: "Cambio deshecho.",
      saved: "Documentos guardados.",
      proposalRejected: "Propuesta rechazada.",
      historyTitle: "Evoluci\xF3n del an\xE1lisis",
      historyIntro: "Historial de esta sesi\xF3n: los \xFAltimos {{reports}} an\xE1lisis. Las comparaciones usan la misma r\xFAbrica; un cambio de puntuaci\xF3n no demuestra una mejora del software.",
      historyChanged: "Cambiado en esta rama",
      export: "Exportar",
      heading: "Entiende d\xF3nde tendr\xE1 que adivinar tu agente",
      newSpec: "Nueva spec",
      scope: "Se eval\xFAa:",
      start: {
        none: "SpecTorque ha le\xEDdo esta carpeta y no ha encontrado documentos de specs. Elige c\xF3mo empezar.",
        folder: "Carpeta abierta:",
        new: "Responde a unas preguntas y obt\xE9n un primer borrador.",
        import: "Revisa archivos Markdown de este ordenador.",
        providerName: "Conectar un proveedor",
        provider: "Lee elementos de trabajo de Azure Boards, Jira Cloud o GitHub Projects.",
        example: "Mira una revisi\xF3n terminada antes de usar tus documentos."
      },
      overview: "Resumen de la evaluaci\xF3n",
      epicAssessment: "Evaluaci\xF3n EPIC",
      partialAssessment: "Evaluaci\xF3n parcial",
      heuristicRubric: "R\xFAbrica heur\xEDstica",
      dimensionsAssessed: "{{assessed}}/10 dimensiones evaluadas",
      reachable: "M\xE1ximo alcanzable: {{value}}",
      unknownsVisible: "Lo desconocido permanece visible.",
      unknown: "Desconocido",
      findingsLabel_one: "hallazgo",
      findingsLabel_other: "hallazgos",
      decisionMarkers_one: "marcador de decisi\xF3n reconocido",
      decisionMarkers_other: "marcadores de decisi\xF3n reconocidos",
      references: "referencias",
      unassessed: "pr\xE1cticas sin evaluar",
      methodNote: "Las reglas buscan evidencias; no certifican correcci\xF3n ni completitud. Las decisiones de producto siguen siendo tuyas.",
      report: "Informe",
      undo: "Deshacer",
      saveNew: "Guardar como archivos nuevos",
      viewFindings: "Hallazgos",
      viewPractices: "40 pr\xE1cticas",
      viewTraceability: "Trazabilidad",
      viewDecisions: "Decisiones",
      filterFindings: "Filtrar hallazgos",
      allSeverities: "Todos",
      errors: "Errores",
      warnings: "Advertencias",
      noFindings: "Sin hallazgos para este filtro. Revisa tambi\xE9n las pr\xE1cticas y los marcadores de decisi\xF3n reconocidos.",
      noDecisions: "No hay marcadores de decisi\xF3n reconocidos. Solo cuentan las l\xEDneas de especificaciones, planes y tareas marcadas con NEEDS CLARIFICATION o PENDIENTE DE ACLARAR, o que coinciden con los marcadores y encabezados de .spectorque.json (specs.decisions); las decisiones escritas de otra forma no.",
      linked: "Vinculada",
      unresolved: "Sin resolver",
      noReferences: "No se han encontrado referencias entre los documentos seleccionados.",
      linkNote: "Un v\xEDnculo no demuestra que el c\xF3digo implemente el requisito.",
      previous: "Comparaci\xF3n anterior",
      inMemory: "En memoria",
      selectArtifact: "Selecciona un documento",
      editor: "Editor del texto del documento",
      directEdits: "La edici\xF3n directa permanece en memoria. Exporta los documentos para conservarla.",
      footer: "Evidencias antes que suposiciones.",
      creditSplit: "autom\xE1tico {{automatic}} \xB7 +{{confirmed}} confirmado"
    },
    builder: {
      title: "De una idea a documentos revisables",
      intro: "Lo desconocido se convierte en una pregunta, no en una suposici\xF3n.",
      steps: "Pasos del asistente",
      stepPurpose: "Prop\xF3sito",
      stepBehavior: "Comportamiento",
      stepBoundaries: "L\xEDmites",
      stepVerification: "Verificaci\xF3n",
      name: "Nombre del proyecto",
      namePlaceholder: "Reserva de salas",
      purpose: "\xBFQu\xE9 problema resuelve?",
      purposePlaceholder: "Describe el resultado que necesita el usuario.",
      actors: "\xBFQui\xE9n lo utiliza?",
      actorsPlaceholder: "Actores y permisos conocidos.",
      behavior: "\xBFQu\xE9 debe hacer?",
      behaviorPlaceholder: "Un comportamiento por l\xEDnea. Usa DEBE, DEBER\xCDA o PUEDE de forma intencional.",
      exclusions: "\xBFQu\xE9 queda fuera?",
      exclusionsPlaceholder: "L\xEDmites y exclusiones expl\xEDcitos.",
      privacy: "\xBFQu\xE9 datos y restricciones de seguridad existen?",
      privacyPlaceholder: "Indica tambi\xE9n si no son aplicables y por qu\xE9.",
      success: "\xBFC\xF3mo se comprobar\xE1?",
      successPlaceholder: "Criterios observables por requisito; aporta solo valores decididos.",
      dependencies: "\xBFDe qu\xE9 depende?",
      dependenciesPlaceholder: "Supuestos, servicios y orden necesario.",
      failures: "\xBFQu\xE9 ocurre cuando falla?",
      failuresPlaceholder: "Datos inv\xE1lidos, l\xEDmites y dependencias no disponibles.",
      timeoutHint: "Concreta qu\xE9 ocurre ante un timeout y qui\xE9n decide los reintentos.",
      back: "Anterior",
      continue: "Siguiente",
      create: "Crear y analizar borrador",
      required: "Indica nombre, objetivo y al menos un comportamiento.",
      questions: "\xBFQu\xE9 preguntas siguen abiertas?",
      questionsPlaceholder: "Una pregunta por l\xEDnea. Quedan abiertas en el borrador.",
      against: "Redactar sobre {{feature}}: sus familias de ID, los siguientes n\xFAmeros libres y el prefijo de carpeta",
      unknownFeature: "Caracter\xEDstica desconocida: {{feature}}.",
      unsupportedLayout: "Este borrador no se puede alinear con {{feature}}: solo se admiten carpetas de Spec Kit y gen\xE9ricas.",
      outputExists: "{{folder}} ya contiene documentos; elige otro nombre."
    },
    review: {
      title: "Refinar con evidencia",
      humanReview: "Revisi\xF3n humana",
      selectFinding: "Selecciona un hallazgo para revisar el texto original y proponer un cambio.",
      clarificationQuestion: "Pregunta de aclaraci\xF3n",
      reviewNeeded: "Revisi\xF3n necesaria",
      noClarification: "Sin pregunta de aclaraci\xF3n",
      proposedReplacement: "Texto propuesto",
      defineWord: "definir {{word}}",
      markClarification: "Marcar la aclaraci\xF3n",
      reviewDifference: "Revisar diferencia",
      modelAssistance: "Asistencia de un modelo",
      modelRoute: "Ruta del modelo",
      currentAgent: "Mi agente actual",
      shareContext: "Comparte el contexto con tu agente. La aplicaci\xF3n no realiza otra llamada.",
      exportContext: "Exportar contexto",
      model: "Modelo",
      installedModel: "Tu modelo instalado",
      modelId: "El ID de tu modelo",
      apiKeyMemory: "API key \xB7 solo en memoria",
      openaiNotice: "Al pulsar, enviar\xE1s el texto y contexto a OpenAI usando tu cuenta y sus tarifas.",
      ollamaNotice: "Se enviar\xE1 al servicio Ollama en este equipo.",
      requesting: "Solicitando\u2026",
      requestProposal: "Solicitar propuesta",
      proposedChange: "Cambio propuesto",
      originalWording: "Texto original",
      writeToDisk: "Escribir este cambio en el proyecto local",
      reject: "Rechazar",
      accept: "Aceptar cambio"
    },
    connect: {
      title: "El mismo motor, en tu entorno",
      intro: "Las integraciones comparten an\xE1lisis y evidencias. Comprueba SpecTorque {{version}} en la matriz de versiones probadas antes de instalar.",
      claudeSurface: "Plugin + Mod nativo",
      claudeThen: "Ejecuta /spectorque",
      codexSurface: "Plugin + visor integrado",
      codexThen: "Conf\xEDa en el worktree local, elige $spec-setup en el men\xFA $, confirma la ra\xEDz y autoriza la escritura protegida. Abre un chat local nuevo para $spec-view.",
      opencodeSurface: "Herramientas + panel de terminal",
      opencodeThen: "A\xF1ade la entrada a plugins en ~/.config/opencode/cli.json, reinicia OpenCode y luego /spectorque",
      piSurface: "Comandos + widgets",
      piThen: 'Luego /spectorque. En ThinkRail, a\xF1ade antes "npm:pi-spectorque" a packages en el .pi/settings.json del proyecto y conf\xEDa en el proyecto',
      vscodeSurface: "Extensi\xF3n + banco de trabajo",
      vscodeThen: "Ejecuta SpecTorque: Open Specification Workbench",
      mcpTitle: "Servidor MCP",
      fromNpm: "Desde npm, en cualquier cliente MCP:",
      fromCheckout: "Desde una copia local del repositorio:",
      noWrites: "Las propuestas no escriben archivos a trav\xE9s de MCP. Revisa y aplica en el banco de trabajo o con las herramientas de edici\xF3n de tu agente.",
      copy: "Copiar",
      copied: "Copiado",
      copyFor: "Copiar el fragmento de {{name}}",
      copyFailed: "No copiado"
    },
    scopedReview: {
      unreachable: "No se puede conectar con el workbench local. Rein\xEDcialo, abre la direcci\xF3n que muestra con ?review=1 y vuelve a pegar los datos de revisi\xF3n. No se escribi\xF3 ning\xFAn archivo.",
      rejected: "Cambio rechazado. No se escribi\xF3 ning\xFAn archivo.",
      reviewFailed: "Fall\xF3 la revisi\xF3n.",
      saved: "Cambio guardado. Actualiza el alcance seleccionado en Codex.",
      saveFailed: "Fall\xF3 el guardado.",
      title: "Revisar un cambio de Codex",
      input: "Datos de revisi\xF3n del visor de Codex",
      verify: "Verificar revisi\xF3n",
      verified: "Diferencia verificada",
      before: "Antes",
      after: "Despu\xE9s",
      reject: "Rechazar cambio",
      approve: "Aprobar y escribir en disco",
      invalid: "Los datos de revisi\xF3n no son v\xE1lidos. Vuelve a copiarlos desde el visor de Codex. No se escribi\xF3 ning\xFAn archivo."
    },
    scopedExport: {
      unavailable: "Exportaci\xF3n no disponible.",
      requested: "Descarga solicitada.",
      unreachable: "No se puede conectar con el workbench local. Rein\xEDcialo, abre la direcci\xF3n que muestra con ?export=1 y vuelve a pegar la selecci\xF3n de exportaci\xF3n.",
      failed: "Fall\xF3 la exportaci\xF3n.",
      title: "Exportar una evaluaci\xF3n de Codex",
      input: "Selecci\xF3n de exportaci\xF3n del visor de Codex",
      json: "Descargar JSON",
      zip: "Descargar ZIP",
      invalid: "La selecci\xF3n de exportaci\xF3n no es v\xE1lida. Vuelve a copiarla desde el visor de Codex."
    },
    connection: {
      notStarted: "Inicia el workbench local para usar esta conexi\xF3n: npm start.",
      unreachable: "No se puede conectar con el workbench local. Rein\xEDcialo, abre la direcci\xF3n que muestra y vuelve a intentarlo."
    },
    archive: {
      unsafePath: "La ruta de un documento no es segura para exportarla.",
      duplicatePath: "Dos documentos tendr\xEDan la misma ruta en un sistema de archivos port\xE1til.",
      tooLarge: "Los documentos superan los {{size}} MB. Exporta una funcionalidad cada vez."
    },
    scope: {
      git: "Git no pudo completar esta operaci\xF3n en este proyecto. Detalle: {{detail}}",
      base: "La revisi\xF3n base falta o no se puede usar. Detalle: {{detail}}",
      limit: "Este alcance tiene demasiados documentos para leerlos. Elige un alcance menor. Detalle: {{detail}}",
      feature: "La funcionalidad seleccionada no est\xE1 en este proyecto. Detalle: {{detail}}",
      config: "La configuraci\xF3n de .spectorque.json no es v\xE1lida. Detalle: {{detail}}",
      depth: "El proyecto tiene carpetas anidadas a demasiada profundidad para leerlas. Detalle: {{detail}}",
      size: "Este alcance contiene un documento de m\xE1s de 1 MB, que no se lee. Detalle: {{detail}}",
      path: "La ruta pedida no contiene documentos analizados. Detalle: {{detail}}"
    },
    source: {
      tooManyFiles: "Importa como m\xE1ximo {{files}} archivos Markdown.",
      notMarkdown: "Usa archivos Markdown de menos de {{size}} MB.",
      onlyTemplates: "Solo se seleccionaron plantillas. Las plantillas de Spec Kit y Spec Kitty no se analizan.",
      duplicateNames: "Nombres de archivo duplicados: importa una carpeta de funcionalidad cada vez.",
      importFolder: "Importar carpeta del proyecto",
      noFolderDocuments: "La carpeta no contiene archivos de especificaci\xF3n ni de planificaci\xF3n reconocidos.",
      folderTooManyEntries: "Selecciona una carpeta con un m\xE1ximo de {{entries}} archivos, incluidos los que se ignoran.",
      folderTooManyDocuments: "Selecciona una carpeta con un m\xE1ximo de {{files}} archivos de especificaci\xF3n y planificaci\xF3n reconocidos.",
      folderFileTooLarge: "Cada archivo de especificaci\xF3n o planificaci\xF3n puede ocupar como m\xE1ximo {{size}} MB.",
      folderTooLarge: "Los archivos de especificaci\xF3n y planificaci\xF3n seleccionados superan los {{total}} MB. Elige una carpeta m\xE1s peque\xF1a.",
      loadInterrupted: "El banco de trabajo cambi\xF3 mientras se cargaban los documentos. Vuelve a intentarlo cuando termines de editar.",
      import: "Importar archivos",
      importMenu: "Importar",
      importFolderHint: "Conserva las rutas del proyecto y los metadatos de planificaci\xF3n.",
      importFilesHint: "Usa archivos Markdown individuales.",
      reviewDraft: "Revisar borrador",
      reload: "Actualizar proyecto local",
      specText: "Pega el texto que quieres revisar",
      pastedName: "Texto importado",
      analyzeText: "Analizar texto",
      tooManyDocuments: "Este proyecto tiene {{total}} documentos, m\xE1s de {{limit}} a la vez. Elige una funcionalidad.",
      repository: "Repositorio p\xFAblico o carpeta de GitHub",
      importing: "Importando\u2026",
      findArtifacts: "Buscar documentos",
      startServer: "Abre el servidor local para conectar GitHub y archivos.",
      archived: "archivado",
      rootFeature: "Carpeta principal",
      reading: "Leyendo\u2026",
      changedMark: "Cambiada",
      loose: "Fuera de una funcionalidad",
      inText: "Encontrado en su texto",
      searchNames: "Buscar por nombre",
      clearSearch: "Borrar b\xFAsqueda",
      changedHint: "Las funcionalidades que cambia esta rama",
      allHint: "Todas las funcionalidades, evaluadas juntas",
      featureList: "Funcionalidades y documentos",
      noDocuments: "Sin documentos",
      documents_one: "{{count}} documento",
      documents_other: "{{count}} documentos",
      features_one: "{{count}} funcionalidad",
      features_other: "{{count}} funcionalidades",
      featureGone: "{{feature}} ya no est\xE1 en esta fuente. Se muestran todos sus documentos.",
      samples: "Explorar ejemplos",
      ambiguousDraft: "Borrador ambiguo",
      fullSample: "Spec + plan + tareas",
      privacy: "An\xE1lisis local. Sin telemetr\xEDa.",
      change: "Cambiar",
      readAt: "Le\xEDdo: {{time}}",
      notUploaded: "No se sube nada",
      draftLines_one: "spec.md \xB7 {{count}} l\xEDnea",
      draftLines_other: "spec.md \xB7 {{count}} l\xEDneas",
      notAFile: "A\xFAn no es un archivo",
      notYours: "No es tu proyecto",
      anotherExample: "Otro ejemplo",
      refresh: "Actualizar",
      refreshing: "Actualizando\u2026",
      capturedOn: "Capturado {{at}}",
      items_one: "{{count}} elemento",
      items_other: "{{count}} elementos",
      sessionExpired: "Sesi\xF3n terminada",
      reconnect: "Reconectar",
      importedSnapshot: "Snapshot importado",
      reimport: "Reimportar",
      status: {
        disk: "En disco",
        memory: "En memoria",
        unsaved: "Sin guardar",
        noToken: "Sin token",
        readOnly: "Solo lectura",
        offline: "Sin conexi\xF3n",
        demo: "Demo"
      },
      sessionLeft: "quedan {{time}}"
    },
    confirm: {
      heading: "Confirmaci\xF3n humana",
      explain: "Ninguna comprobaci\xF3n puede verificar esta pr\xE1ctica. Cita las l\xEDneas que revisaste y conf\xEDrmala. La confirmaci\xF3n cuenta solo mientras los documentos citados no cambien.",
      evidence: "L\xEDneas que revisaste para {{practice}}",
      reviewer: "Nombre de quien revisa",
      submit: "Confirmar {{practice}}",
      submitAgain: "Confirmar {{practice}} de nuevo",
      busy: "Confirmando\u2026",
      done: "{{practice}} confirmada.",
      unsaved: "Guarda o recarga tus cambios antes de confirmar: la confirmaci\xF3n se vincula a los documentos en disco.",
      stale: "Obsoleta: un documento citado cambi\xF3 desde que {{reviewer}} la confirm\xF3 el {{date}}. No da cr\xE9dito. Revisa la evidencia y confirma de nuevo.",
      credited: "Confirmada por {{reviewer}} el {{date}}. Cuenta en la puntuaci\xF3n.",
      pending: "Confirmada por {{reviewer}} el {{date}}. A\xFAn sin cr\xE9dito: otra pr\xE1ctica de su dimensi\xF3n no tiene se\xF1al.",
      list: "Confirmaciones ({{count}})",
      error: {
        unknownPractice: "Esa pr\xE1ctica no est\xE1 en el cat\xE1logo.",
        noEvidence: "Selecciona al menos una l\xEDnea que revisaste.",
        tooMuchEvidence: "Selecciona como m\xE1ximo {{lines}} l\xEDneas.",
        missingLine: "Una l\xEDnea citada ya no existe. Actualiza el proyecto.",
        noReviewer: "Escribe un nombre de hasta {{characters}} caracteres, en una sola l\xEDnea."
      },
      confirmedTag: "confirmada",
      staleTag: "obsoleta"
    },
    hint: {
      about: "M\xE1s informaci\xF3n: {{title}}"
    },
    limit: {
      refused: {
        workspaceFiles: "Esta carpeta tiene demasiados archivos para listarlos. Inicia SpecTorque en un repositorio git o en una carpeta m\xE1s peque\xF1a.",
        documentSize: "El documento supera {{size}} MB. Div\xEDdelo y vuelve a intentarlo.",
        analysis: "Hay m\xE1s de {{files}} documentos, o alguno supera {{size}} MB. Reduce la selecci\xF3n.",
        replacement: "El texto propuesto supera los {{characters}} caracteres. Ac\xF3rtalo.",
        requestSize: "Los documentos superan los {{size}} MB en una sola operaci\xF3n. Abre una funcionalidad cada vez.",
        githubFiles: "El repositorio tiene m\xE1s de {{files}} documentos de specs. Pega la URL de la carpeta de una funcionalidad.",
        githubSize: "Un documento del repositorio supera {{size}} MB. Pega la URL de una carpeta que no lo contenga.",
        githubTree: "El repositorio es demasiado grande para que GitHub lo liste entero. Importa una carpeta local.",
        githubRate: "GitHub no acepta m\xE1s peticiones por ahora. Vuelve a intentarlo m\xE1s tarde o importa archivos locales."
      },
      title: {
        read: "L\xEDmites de una lectura",
        list: "L\xEDmite de esta lista",
        selection: "{{items}} elementos por lectura",
        requests: "L\xEDmite de peticiones",
        connections: "{{connections}} conexiones abiertas como m\xE1ximo",
        documents: "{{files}} documentos a la vez",
        fileSize: "{{size}} MB por archivo",
        entries: "{{entries}} archivos como m\xE1ximo",
        folderSize: "{{total}} MB por carpeta",
        depth: "{{depth}} niveles de carpetas",
        scope: "L\xEDmites de un alcance",
        archive: "{{size}} MB por exportaci\xF3n",
        lines: "{{lines}} l\xEDneas por confirmaci\xF3n",
        name: "{{characters}} caracteres como m\xE1ximo",
        snapshot: "{{size}} MB por snapshot",
        request: "{{size}} MB por operaci\xF3n",
        repository: "L\xEDmite para repositorios p\xFAblicos",
        history: "\xDAltimos {{reports}} an\xE1lisis"
      },
      why: {
        allCards: "Las tarjetas se leen en el orden del Project hasta llegar a {{cards}} tarjetas o {{size}} MB. Si alguna no cabe, el resumen dice cu\xE1ntas. Para leerlas, divide el Project o archiva las que no necesites.",
        openCards: "Las tarjetas abiertas se leen en el orden del Project hasta llegar a {{cards}} tarjetas o {{size}} MB. Si alguna no cabe, el resumen dice cu\xE1ntas. Para leerlas, divide el Project.",
        projects: "A GitHub se le piden los {{projects}} Projects actualizados m\xE1s recientemente, y los cerrados no se muestran. Para leer otro, prepara un comando con su n\xFAmero en Fuentes, en \xABInspeccionar un snapshot de Lifecycle\xBB.",
        scopeList: "Cada lista muestra {{options}} entradas como m\xE1ximo. Tambi\xE9n se omiten los nombres que SpecTorque no puede leer. Para leer otro \xE1mbito, escr\xEDbelo y prepara un comando en Fuentes, en \xABInspeccionar un snapshot de Lifecycle\xBB.",
        itemList: "La lista muestra {{options}} elementos como m\xE1ximo, o menos si el proveedor omite alguno. Los dem\xE1s tambi\xE9n se pueden leer: a\xF1ade sus IDs a mano, hasta {{items}} elementos en total.",
        selection: "Una captura contiene {{items}} elementos como m\xE1ximo. Lee primero estos; despu\xE9s selecciona los dem\xE1s y l\xE9elos en otra captura.",
        providerRequests: "Este l\xEDmite lo pone el proveedor, y otras herramientas que usan la misma cuenta tambi\xE9n pueden consumirlo. SpecTorque no reintenta por su cuenta.",
        connections: "Cada conexi\xF3n guarda una credencial en memoria, as\xED que este servidor local admite {{connections}}. Cada una se cierra a los {{minutes}} minutos. Las de otras pesta\xF1as tambi\xE9n cuentan.",
        documents: "SpecTorque lee {{files}} documentos a la vez como m\xE1ximo para que el an\xE1lisis siga siendo r\xE1pido. Trabaja con una funcionalidad o con una carpeta m\xE1s peque\xF1a.",
        fileSize: "Un documento m\xE1s largo no se recorta, porque un an\xE1lisis parcial llevar\xEDa a error. Div\xEDdelo en varios archivos.",
        entries: "El navegador entrega todos los archivos de la carpeta, tambi\xE9n los que no se leen, como las dependencias. Elige la carpeta que contiene las specs.",
        workspaceFiles: "Se listan {{entries}} archivos como m\xE1ximo. En un repositorio git no cuentan los archivos ignorados, como las dependencias.",
        folderSize: "Es la suma de los archivos de especificaci\xF3n y planificaci\xF3n. Los dem\xE1s archivos de la carpeta no cuentan.",
        scope: "Una lectura admite {{files}} documentos, y la planificaci\xF3n, {{total}} MB. El detalle del mensaje indica qu\xE9 l\xEDmite se ha alcanzado.",
        depth: "No se leen carpetas anidadas a m\xE1s de {{depth}} niveles. Inicia SpecTorque en una carpeta m\xE1s cercana a las specs.",
        archive: "El ZIP se crea en memoria, as\xED que sus documentos pueden sumar {{size}} MB como m\xE1ximo.",
        lines: "Una confirmaci\xF3n dice que una persona ha le\xEDdo cada l\xEDnea citada. Elige las que mejor la respaldan.",
        name: "El nombre se guarda con la confirmaci\xF3n en un archivo de texto y aparece en el informe, as\xED que debe caber en una l\xEDnea.",
        snapshot: "Las capturas que crea SpecTorque ya respetan {{size}} MB. Captura menos elementos e importa el archivo nuevo.",
        replacement: "Una propuesta cambia una l\xEDnea del documento. Divide un texto m\xE1s largo en varios requisitos.",
        request: "El Workbench env\xEDa los documentos abiertos al servidor local de este ordenador, {{size}} MB como m\xE1ximo cada vez.",
        repositoryFiles: "Cada documento es una petici\xF3n, y GitHub permite pocas sin token. Con la URL de una carpeta solo se lee su contenido.",
        repositoryTree: "GitHub ha devuelto una lista de archivos incompleta. SpecTorque no la analiza, porque podr\xEDan faltar documentos sin que se note.",
        repositoryRequests: "Los repositorios p\xFAblicos se leen sin token, y GitHub limita esas peticiones por direcci\xF3n de red. Los archivos locales no las consumen.",
        history: "Los informes est\xE1n en la memoria de esta pesta\xF1a y se pierden al cerrarla. Exporta un informe para conservarlo."
      }
    }
  },
  dimension: {
    E1: "Sin ambig\xFCedad",
    E2: "Singularidad",
    E3: "Verificabilidad",
    P1: "Control de dependencias",
    P2: "Completitud",
    I1: "Conformidad",
    I2: "Coherencia",
    I3: "Comprensibilidad",
    C1: "Disciplina de alcance",
    C2: "Planificaci\xF3n de la implementaci\xF3n"
  },
  practice: {
    E1: {
      "1": "B\xFAsqueda expl\xEDcita de aclaraciones",
      "2": "Requisitos cuantificados y medibles",
      "3": "Vocabulario y enumeraciones acotados",
      "4": "Coherencia normativa y estructural",
      "5": "L\xEDmites de alcance y de verificaci\xF3n"
    },
    E2: {
      "1": "Enunciados de comportamiento at\xF3micos",
      "2": "Hechos de arquitectura y dise\xF1o singulares",
      "3": "Riesgos, supuestos y casos l\xEDmite aislados",
      "4": "Definiciones y escenarios singulares",
      "5": "Propiedades de seguridad y privacidad singulares"
    },
    E3: {
      "1": "Criterios y resultados de verificaci\xF3n",
      "2": "M\xE9todos de validaci\xF3n",
      "3": "Cobertura de la verificaci\xF3n",
      "4": "Cierre y preparaci\xF3n de la verificaci\xF3n"
    },
    P1: {
      "1": "Supuestos y dependencias declarados",
      "2": "Restricciones y alcance expl\xEDcitos",
      "3": "Trazabilidad de dependencias por requisito",
      "4": "Verificaci\xF3n de dependencias y gesti\xF3n de fallos"
    },
    P2: {
      "1": "Cobertura de requisitos funcionales y de usuario",
      "2": "Comportamiento excepcional y definici\xF3n del alcance",
      "3": "Restricciones operativas y de calidad",
      "4": "Planificaci\xF3n de dependencias y entregas",
      "5": "Gesti\xF3n de la completitud"
    },
    I1: {
      "1": "Estructura de documento estandarizada",
      "2": "Identificadores de requisito estables y \xFAnicos",
      "3": "Declaraci\xF3n expl\xEDcita de plantilla"
    },
    I2: {
      "1": "Terminolog\xEDa compartida",
      "2": "Identificadores y notaci\xF3n uniformes",
      "3": "Alineaci\xF3n entre documentos",
      "4": "Organizaci\xF3n coherente"
    },
    I3: {
      "1": "Organizaci\xF3n estructurada de los documentos",
      "2": "Navegaci\xF3n entre documentos",
      "3": "Apoyo a la comprensi\xF3n"
    },
    C1: {
      "1": "Especificaci\xF3n del comportamiento del producto",
      "2": "Separaci\xF3n entre producto y proyecto",
      "3": "Transici\xF3n trazable a la implementaci\xF3n"
    },
    C2: {
      "1": "Contexto t\xE9cnico y fundamentos",
      "2": "Organizaci\xF3n de tareas",
      "3": "Trazabilidad de requisitos a implementaci\xF3n",
      "4": "Modelos de datos y evoluci\xF3n"
    }
  },
  status: {
    supported: "cubierta",
    partial: "parcial",
    missing: "ausente",
    unknown: "desconocida",
    not_applicable: "no aplicable"
  },
  role: {
    spec: "especificaci\xF3n",
    plan: "plan",
    tasks: "tareas",
    instructions: "instrucciones",
    context: "contexto"
  },
  finding: {
    E1: {
      "2": {
        "unbounded-wording": {
          message: "Expresi\xF3n sin l\xEDmite: \xAB{{term}}\xBB.",
          suggestion: "Especifica el comportamiento observable y sus condiciones. Pregunta por cualquier l\xEDmite que falte."
        }
      },
      "3": {
        "pronoun-subject": {
          message: "El sujeto depende de un pronombre.",
          suggestion: "Nombra el actor o el componente responsable."
        }
      }
    },
    I1: {
      "2": {
        "missing-identifier": {
          message: "El requisito no tiene un identificador estable.",
          suggestion: "Asigna un ID de requisito estable y refer\xE9ncialo desde las tareas."
        },
        "duplicate-identifier": {
          message: "Identificador de requisito duplicado: {{id}}.",
          suggestion: "Asigna ID distintos a obligaciones distintas dentro de esta funcionalidad."
        }
      }
    },
    E2: {
      "1": {
        "compound-obligation": {
          message: "Esta afirmaci\xF3n puede contener obligaciones independientes.",
          suggestion: "Comprueba si las obligaciones pueden fallar por separado; si es as\xED, div\xEDdelas."
        }
      }
    },
    I2: {
      "3": {
        "undefined-reference": {
          message: "La referencia {{id}} no tiene definici\xF3n en las especificaciones aportadas.",
          suggestion: "Corrige la referencia o incluye la especificaci\xF3n que la define."
        },
        "defined-outside-scope": {
          message: "La referencia {{id}} no tiene definici\xF3n en este alcance; est\xE1 definida fuera de \xE9l, en {{path}}:{{line}}.",
          suggestion: "Si es el requisito al que se refiere, incluye su especificaci\xF3n en el alcance o califica la referencia; si no, corrige la referencia."
        },
        "opposite-obligations": {
          message: "Hay obligaciones opuestas que describen el mismo comportamiento.",
          suggestion: "Resuelve el conflicto con {{path}}:{{line}}."
        }
      }
    },
    P2: {
      "5": {
        "open-decision": {
          message: "Decisi\xF3n de producto sin resolver",
          suggestion: "Registra la decisi\xF3n de producto expl\xEDcita. Usa el editor de fuentes para introducir los nuevos valores aprobados."
        }
      }
    }
  },
  reason: {
    "not-applicable": "{{reason}}",
    "select-one-feature": "Selecciona una funcionalidad para evaluar la completitud de los documentos complementarios y la coherencia entre artefactos.",
    "missing-roles": "No evaluada: aporta artefactos de tipo {{roles}}.",
    "check-satisfied": "La comprobaci\xF3n determinista se cumple; una revisi\xF3n sem\xE1ntica a\xFAn puede encontrar carencias.",
    "signals-found": "Se encontraron se\xF1ales textuales. Su presencia no demuestra completitud ni correcci\xF3n.",
    "no-evidence": "Esta comprobaci\xF3n no encontr\xF3 evidencia en los artefactos aportados.",
    "unrecognized-requirements": "Identificadores sin una forma reconocida (FR, NFR, REQ, R, RF o RNF y un n\xFAmero) en l\xEDneas de requisito o encabezados: {{count}} (se muestran hasta cinco: {{ids}}). No se puede establecer si las tareas los alcanzan; si son requisitos, usa una de esas formas.",
    "uncited-success-criteria": "Criterios de \xE9xito con un modal normativo que ninguna tarea cita: {{count}} (se muestran hasta cinco: {{ids}}). C\xEDtalos en las tareas que los cumplen o verifican."
  },
  fix: {
    E1: {
      "1": "Registra las decisiones sin resolver como preguntas concretas, o indica expl\xEDcitamente que no queda ninguna.",
      "2": "Indica el resultado medible y las condiciones de operaci\xF3n; pregunta por los valores desconocidos.",
      "3": "Define los t\xE9rminos del dominio y enumera los valores admitidos.",
      "4": "Usa DEBE, DEBER\xCDA o PUEDE de forma intencionada y coherente; conserva la obligaci\xF3n elegida.",
      "5": "Indica las exclusiones expl\xEDcitas y los l\xEDmites de la verificaci\xF3n."
    },
    E2: {
      "1": "Separa las obligaciones independientes y mant\xE9n juntas las condiciones de una misma obligaci\xF3n.",
      "2": "Registra cada hecho de dise\xF1o como una afirmaci\xF3n separada en el plan.",
      "3": "Da a cada riesgo, supuesto o caso l\xEDmite su propia entrada.",
      "4": "Define un comportamiento por escenario y un concepto por definici\xF3n.",
      "5": "Indica las obligaciones de seguridad y privacidad aplicables como requisitos separados y comprobables."
    },
    E3: {
      "1": "Vincula cada requisito con criterios de aceptaci\xF3n observables.",
      "2": "Describe un m\xE9todo ejecutable o manual para comprobar cada resultado.",
      "3": "Cubre los escenarios normales, excepcionales y de l\xEDmite.",
      "4": "Indica qu\xE9 evidencia se necesita para dar por completa la verificaci\xF3n."
    },
    P1: {
      "1": "Declara las dependencias y los supuestos, incluida su ausencia expl\xEDcita cuando corresponda.",
      "2": "Documenta las restricciones que afectan a las soluciones viables.",
      "3": "Vincula cada dependencia o riesgo con el requisito o la tarea a la que afecta.",
      "4": "Indica c\xF3mo se comprueban las dependencias y qu\xE9 ocurre cuando fallan."
    },
    P2: {
      "1": "Identifica los actores, las capacidades y el alcance previstos; la completitud sigue necesitando una revisi\xF3n del dominio.",
      "2": "Describe las entradas no v\xE1lidas, los fallos, los estados vac\xEDos y las exclusiones relevantes.",
      "3": "Describe las expectativas operativas y no funcionales aplicables.",
      "4": "Describe un orden de entrega y sus requisitos previos.",
      "5": "Haz seguimiento de las preguntas sin responder hasta registrar una decisi\xF3n y un responsable."
    },
    I1: {
      "1": "Organiza los documentos por prop\xF3sito con encabezados reconocibles.",
      "2": "Da a cada requisito un identificador estable y \xFAnico.",
      "3": "Declara la convenci\xF3n del documento y val\xEDdala."
    },
    I2: {
      "1": "Usa un glosario compartido y nombres de dominio coherentes.",
      "2": "Mant\xE9n coherentes la sintaxis de los identificadores y las referencias.",
      "3": "Referencia los identificadores de requisitos desde los planes y las tareas, y despu\xE9s revisa su concordancia sem\xE1ntica.",
      "4": "Usa una organizaci\xF3n predecible en los artefactos relacionados."
    },
    I3: {
      "1": "Agrupa la informaci\xF3n en secciones navegables con encabezados significativos.",
      "2": "Enlaza las especificaciones, los planes y las tareas relacionados.",
      "3": "Explica el prop\xF3sito del producto e incluye un ejemplo concreto."
    },
    C1: {
      "1": "Indica el comportamiento requerido desde la perspectiva del usuario o del sistema.",
      "2": "Mant\xE9n el comportamiento identificable y sit\xFAa las decisiones de implementaci\xF3n en artefactos de apoyo.",
      "3": "Vincula las tareas con los requisitos que implementan."
    },
    C2: {
      "1": "Documenta en el plan el contexto t\xE9cnico y la compatibilidad requerida.",
      "2": "Divide la entrega en tareas que se puedan comprobar por separado.",
      "3": "Registra los ID de requisito que atiende cada tarea; los enlaces por s\xED solos no demuestran la implementaci\xF3n.",
      "4": "Describe los contratos de datos o de interfaz relevantes y los requisitos de evoluci\xF3n."
    }
  },
  planning: {
    header: "Estado documental \xB7 Las casillas no acreditan implementaci\xF3n.",
    partialScope: "Alcance parcial. Pueden faltar referencias externas.",
    empty: "Sin elementos en el alcance.",
    checked: "Casillas marcadas {{checked}}",
    needsRefinement: "Pendiente de refinamiento",
    human: "Requiere intervenci\xF3n humana",
    ordering: "El orden refleja relaciones declaradas. El paralelismo requiere revisi\xF3n humana.",
    level: "Nivel de dependencia documental {{level}} \xB7 {{units}}",
    impactSince: "Impacto potencial desde {{commit}}",
    artifact: {
      done: "presente",
      ready: "pendiente",
      blocked: "bloqueado",
      skipped: "omitido"
    },
    label: {
      "resolve-dependency": "revisar dependencias",
      clarify: "aclarar la decisi\xF3n",
      refine: "refinar la definici\xF3n",
      reconcile: "contrastar las fuentes",
      "review-evidence": "revisar evidencias",
      blocked: "bloqueado",
      review: "revisar",
      unknown: "sin determinar",
      "prerequisites-recorded": "prerrequisitos registrados",
      requires: "depende de",
      "replaced-by": "sustituido por",
      replaces: "sustituye a",
      upstream: "entrada",
      downstream: "salida",
      covers: "cubre",
      artifact: "artefacto",
      invalid: "formato no v\xE1lido",
      "unrecognized-roadmap": "formato de hoja de ruta desconocido",
      duplicate: "identificador duplicado",
      unresolved: "referencia sin resolver en el alcance",
      "ambiguous-path": "ruta ambigua: se lee desde la ra\xEDz",
      conflict: "estados contradictorios",
      "open-tasks": "estado final con tareas abiertas",
      "requires-cycle": "ciclo de dependencias",
      "replaces-cycle": "ciclo de sustituciones",
      "inconsistent-dependency": "prerrequisito pendiente",
      "review-replacement": "revisar sustituci\xF3n",
      decision: "decisi\xF3n pendiente",
      question: "pregunta pendiente",
      drift: "fuentes discrepantes",
      "snapshot-only": "sin eventos observados",
      "missing-definition": "sin definici\xF3n",
      "legacy-bmad": "BMAD anterior, solo Markdown",
      "custom-schema": "esquema sin validar",
      "not-observed": "artefacto sin observar",
      "shared-artifact": "un documento satisface varias reglas",
      "issue-not-observed": "incidencia fuera de la exportaci\xF3n",
      "issue-open": "incidencia a\xFAn abierta",
      "issue-closed": "incidencia ya cerrada"
    }
  },
  report: {
    title: "Informe de SpecTorque: {{name}}",
    revision: "Revisi\xF3n: `{{id}}`",
    versions: "Motor: {{engine}} \xB7 R\xFAbrica: {{rubric}}",
    translated: "Informe traducido. El registro can\xF3nico es la evaluaci\xF3n JSON (`spectorque analyze --json`), en ingl\xE9s.",
    scoreIncomplete: "Puntuaci\xF3n: incompleta ({{assessed}}/10 dimensiones evaluadas)",
    score: "Puntuaci\xF3n: {{score}}/{{maximum}} \xB7 m\xE1ximo alcanzable en este alcance: {{reachable}}",
    disclaimer: "Es una heur\xEDstica basada en evidencia, no una puntuaci\xF3n de los autores de EPIC, una certificaci\xF3n ISO ni una predicci\xF3n de la correcci\xF3n del software. La mayor\xEDa de las pr\xE1cticas llegan como mucho a parcial, as\xED que el m\xE1ximo alcanzable est\xE1 por debajo de {{maximum}} y depende de las pr\xE1cticas que apliquen.",
    dimensions: "Dimensiones",
    practices: "Pr\xE1cticas",
    findings: "Hallazgos",
    decisions: "Decisiones pendientes (marcadores reconocidos)",
    notAssessed: "no evaluada",
    next: "Siguiente: {{suggestion}}",
    noDecisions: "No hay marcadores de decisi\xF3n reconocidos. Solo cuentan las l\xEDneas de especificaciones, planes y tareas marcadas con NEEDS CLARIFICATION o PENDIENTE DE ACLARAR, o que coinciden con los marcadores y encabezados de .spectorque.json (specs.decisions); las decisiones escritas de otra forma no, as\xED que esto no demuestra que no quede ninguna pendiente.",
    status: {
      supported: "cubierta",
      partial: "parcial",
      missing: "ausente",
      unknown: "desconocida",
      not_applicable: "no aplicable"
    },
    severity: {
      error: "error",
      warning: "aviso",
      info: "informaci\xF3n"
    },
    scoreCredit: "Puntuaci\xF3n: {{score}}/{{maximum}} (autom\xE1tica {{automatic}} \xB7 +{{confirmed}} confirmado) \xB7 m\xE1ximo autom\xE1tico alcanzable en este alcance: {{reachable}}",
    confirmations: "Confirmaciones",
    confirmationsIntro: "Una persona confirm\xF3 estas pr\xE1cticas contra los hashes de documento siguientes. Una confirmaci\xF3n obsoleta no da cr\xE9dito; conf\xEDrmala de nuevo tras revisar el cambio.",
    revisionOf: "revisi\xF3n `{{id}}`"
  },
  presentation: {
    disclaimer: "Evidencia heur\xEDstica, no un certificado de correcci\xF3n.",
    labels: {
      selectScope: "Selecciona el alcance",
      selectFinding: "Selecciona un hallazgo",
      allDocuments: "Todos los documentos",
      changed: "Cambiado en esta rama",
      folder: "Carpeta \xB7 ",
      other: "Otros \xB7 ",
      reviewChange: "Revisar cambio",
      applyChange: "Aplicar el cambio revisado",
      rejectProposal: "Rechazar propuesta",
      filterFeatures: "Filtrar funcionalidades\u2026",
      backToFindings: "Volver a los hallazgos",
      done: "Terminar",
      applyToFile: "Aplicar al archivo",
      keepUnchanged: "Dejar sin cambios",
      allFindings: "Todos los hallazgos"
    },
    replacement: "Texto de reemplazo para la l\xEDnea {{line}}",
    incomplete: "Evaluaci\xF3n incompleta",
    score: "{{score}}/{{maximum}} (m\xE1ximo alcanzable {{reachable}})",
    findings_one: "{{count}} hallazgo",
    findings_other: "{{count}} hallazgos",
    decisions_one: "{{count}} marcador de decisi\xF3n reconocido",
    decisions_other: "{{count}} marcadores de decisi\xF3n reconocidos",
    engine: "motor {{version}}",
    findingHeading: "Hallazgo {{n}} de {{total}} \xB7 {{practice}} \xB7 {{severity}}",
    evidence: "Evidencia: \xAB{{text}}\xBB",
    fix: "Correcci\xF3n: {{suggestion}}",
    workbench: "Banco de trabajo: {{url}}",
    workbenchOpensOn: "Banco de trabajo: {{url}} \u2014 se abre en {{scope}}",
    notAssessed: "no evaluada",
    segment: {
      signal: "se\xF1al",
      verified: "verificada",
      missing: "falta",
      confirmed: "confirmada"
    },
    segments: "se\xF1al {{signal}} \xB7 verificada {{verified}} \xB7 falta {{missing}}",
    allUnavailable: "\xABTodos los documentos\xBB no est\xE1 disponible: este proyecto tiene {{total}} documentos, m\xE1s de {{limit}} analizados a la vez.",
    featureMatches: "{{shown}} de {{total}} funcionalidades coinciden con \xAB{{filter}}\xBB",
    lastFinding: "\xFAltimo: {{finding}}",
    applyTo: "\xBFAplicar este cambio a {{location}}?",
    currentLine: "L\xEDnea {{line}} actual: {{text}}",
    findingFilter: "Filtrar hallazgos ({{shown}} de {{total}})",
    byPractice: "Pr\xE1ctica {{practice}} ({{count}})",
    bySeverity: "Severidad {{severity}} ({{count}})",
    byFile: "Archivo {{path}} ({{count}})",
    creditScore: "{{score}}/{{maximum}} (autom\xE1tico {{automatic}} \xB7 +{{confirmed}} confirmado \xB7 m\xE1ximo autom\xE1tico alcanzable {{reachable}})",
    segmentsConfirmed: "se\xF1al {{signal}} \xB7 verificada {{verified}} \xB7 confirmada {{confirmed}} \xB7 falta {{missing}}",
    confirmations: {
      heading: "Confirmaciones",
      record: "{{practice}} \xB7 {{state}} \xB7 {{reviewer}} \xB7 {{date}} \xB7 revisi\xF3n {{revision}}",
      problem: "Confirmaciones sin aplicar: {{reason}}",
      state: {
        credited: "confirmada, con cr\xE9dito",
        pending: "confirmada, a\xFAn sin cr\xE9dito",
        stale: "obsoleta: cambi\xF3 un documento citado, confirma de nuevo"
      }
    }
  },
  builder: {
    heading: {
      purpose: "Objetivo",
      actors: "Actores",
      requirements: "Requisitos",
      acceptance: "Criterios de aceptaci\xF3n",
      outOfScope: "Fuera de alcance",
      exceptional: "Comportamiento excepcional",
      security: "Seguridad y privacidad",
      openQuestions: "Decisiones pendientes",
      technicalContext: "Contexto t\xE9cnico",
      dependencies: "Dependencias",
      delivery: "Entrega",
      dataModel: "Modelo de datos",
      definitionOfDone: "Definici\xF3n de terminado",
      verification: "M\xE9todo de verificaci\xF3n"
    },
    title: {
      plan: "Plan",
      tasks: "Tareas"
    },
    link: {
      specification: "Especificaci\xF3n",
      tasks: "Tareas",
      plan: "Plan"
    },
    prompt: {
      actors: "\xBFQui\xE9n utiliza el sistema?",
      success: "\xBFQu\xE9 resultado observable demuestra cada requisito?",
      exclusions: "\xBFQu\xE9 se excluye expl\xEDcitamente?",
      failures: "\xBFQu\xE9 ocurre ante fallos y datos inv\xE1lidos?",
      privacy: "\xBFQu\xE9 datos y obligaciones de seguridad son aplicables?",
      dependencies: "\xBFQu\xE9 dependencias y supuestos deben cumplirse?",
      architecture: "Elegir arquitectura y restricciones t\xE9cnicas.",
      dataModel: "Definir los contratos de datos aplicables.",
      verification: "Indicar comandos o comprobaciones manuales."
    },
    noOpenQuestions: "Sin decisiones pendientes declaradas. Revisar con el responsable del producto.",
    implement: "Implementar y verificar",
    done: "Cada requisito tiene evidencia de verificaci\xF3n y las decisiones que afecten al trabajo est\xE1n resueltas.",
    unresolved: {
      acceptance: "Resultados de aceptaci\xF3n",
      exclusions: "Exclusiones de alcance",
      dependencies: "Dependencias",
      failures: "Comportamiento ante fallos",
      privacy: "Aplicabilidad de seguridad y privacidad"
    },
    missingAnswers: "Indica nombre, objetivo y al menos un comportamiento.",
    template: "Pregunta de la plantilla",
    questionsAbove: "Las decisiones pendientes est\xE1n marcadas en las secciones anteriores.",
    unknownFeature: "Caracter\xEDstica desconocida: {{feature}}.",
    unsupportedLayout: "Este borrador no se puede alinear con {{feature}}: solo se admiten carpetas de Spec Kit y gen\xE9ricas.",
    outputExists: "{{folder}} ya contiene documentos; elige otro nombre."
  },
  clarify: {
    reason: {
      "named-option": "La palabra resaltada identifica una opci\xF3n en este requisito.",
      unsupported: "El texto citado no identifica la decisi\xF3n con suficiente precisi\xF3n para formular una pregunta.",
      "already-specified": "La evidencia citada ya especifica esta decisi\xF3n.",
      "conflicting-evidence": "Las fuentes citadas dan valores distintos para la misma decisi\xF3n. Rev\xEDsalas juntas.",
      "ambiguous-reference": "M\xE1s de un requisito vigente define este identificador en la misma funcionalidad.",
      "owner-unavailable": "La evidencia vinculada indica que falta designar al responsable o que no est\xE1 disponible.",
      open: "La evidencia deja esta decisi\xF3n abierta."
    },
    question: {
      "bound-and-measurement": "\xBFQu\xE9 tiempo m\xE1ximo se admite y qu\xE9 eventos marcan el inicio y el fin de su medici\xF3n?",
      bound: "\xBFQu\xE9 tiempo m\xE1ximo se admite en las condiciones de medici\xF3n citadas?",
      measurement: "\xBFQu\xE9 eventos marcan el inicio y el fin de la medici\xF3n del tiempo transcurrido?",
      "bound-and-start": "\xBFQu\xE9 tiempo m\xE1ximo se admite y qu\xE9 evento inicia su medici\xF3n?",
      "bound-and-end": "\xBFQu\xE9 tiempo m\xE1ximo se admite y qu\xE9 evento pone fin a su medici\xF3n?",
      "measurement-start": "\xBFQu\xE9 evento inicia la medici\xF3n del tiempo transcurrido?",
      "measurement-end": "\xBFQu\xE9 evento pone fin a la medici\xF3n del tiempo transcurrido?",
      trigger: "\xBFQu\xE9 evento o condici\xF3n debe activar la retirada descrita aqu\xED?",
      behavior: "\xBFQu\xE9 comportamiento observable demostrar\xEDa que se ha producido la adaptaci\xF3n en las condiciones indicadas?",
      criterion: "\xBFQu\xE9 criterio observable permitir\xEDa determinar si esta acci\xF3n es suficientemente f\xE1cil?",
      disappearance: "\xBFQu\xE9 evento o condici\xF3n debe hacer que desaparezca?"
    }
  },
  preservation: {
    singleLine: "Una propuesta debe reemplazar una sola l\xEDnea.",
    empty: "El reemplazo no puede estar vac\xEDo.",
    quantityAdded: "Cambiar cantidades requiere una decisi\xF3n de producto expl\xEDcita; conserva las cantidades existentes: se a\xF1adi\xF3 {{token}}.",
    quantityRemoved: "Cambiar cantidades requiere una decisi\xF3n de producto expl\xEDcita; conserva las cantidades existentes: se quit\xF3 {{token}}.",
    quantityRepeated: "Cambiar cantidades requiere una decisi\xF3n de producto expl\xEDcita; conserva las cantidades existentes: se repiti\xF3 {{token}} en \xAB{{clause}}\xBB.",
    labelRemoved: "Cambiar etiquetas requiere una decisi\xF3n de producto expl\xEDcita; conserva las etiquetas existentes: se quit\xF3 {{token}}.",
    obligationAdded: "Obligaci\xF3n cambiada: conserva la redacci\xF3n normativa; se a\xF1adi\xF3 {{token}}.",
    obligationRemoved: "Obligaci\xF3n cambiada: conserva la redacci\xF3n normativa; se quit\xF3 {{token}}.",
    obligationRepeated: "Obligaci\xF3n cambiada: conserva la redacci\xF3n normativa; \xAB{{clause}}\xBB a\xF1ade una declaraci\xF3n nueva con {{token}}.",
    identifierAdded: "Conserva los identificadores existentes: se a\xF1adi\xF3 {{token}}.",
    identifierRemoved: "Conserva los identificadores existentes: se quit\xF3 {{token}}.",
    identifierMoved: "Conserva los identificadores existentes: {{token}} debe seguir siendo el identificador propio de esta l\xEDnea.",
    identifierDuplicate: "Conserva los identificadores existentes: {{token}} ya est\xE1 definido en este documento.",
    negativeChanged: "Conserva las cl\xE1usulas negativas literalmente (salvo espacios). Reformular prohibiciones o exclusiones requiere una decisi\xF3n de producto expl\xEDcita: \xAB{{clause}}\xBB se cambi\xF3 o se quit\xF3.",
    negativeAdded: "Conserva las cl\xE1usulas negativas literalmente (salvo espacios). Reformular prohibiciones o exclusiones requiere una decisi\xF3n de producto expl\xEDcita: se a\xF1adi\xF3 \xAB{{clause}}\xBB."
  }
};

// src/core/i18n.ts
var catalogs = { en: en_default, es: es_default };
var plurals = /* @__PURE__ */ new Map();
var strict = typeof process !== "undefined" && Boolean(process.env?.NODE_TEST_CONTEXT);
var reported = /* @__PURE__ */ new Set();
function missing(problem) {
  if (strict) throw new Error(problem);
  if (!reported.has(problem)) {
    reported.add(problem);
    console.warn(`SpecTorque: ${problem}`);
  }
}
function find(tree, key) {
  let node = tree;
  for (const part of key.split(".")) node = typeof node === "object" ? node[part] : void 0;
  return typeof node === "string" ? node : void 0;
}
function lookup(locale, key, count) {
  const tree = catalogs[locale];
  if (typeof count !== "number") return find(tree, key);
  let rules = plurals.get(locale);
  if (!rules) plurals.set(locale, rules = new Intl.PluralRules(locale));
  return find(tree, `${key}_${rules.select(count)}`) ?? find(tree, `${key}_other`) ?? find(tree, key);
}
function translate(locale, key, params = {}) {
  let text = lookup(locale, key, params.count);
  if (text === void 0 && locale !== "en") {
    text = lookup("en", key, params.count);
    if (text !== void 0) missing(`Missing ${locale} message: ${key}`);
  }
  if (text === void 0) {
    missing(find(en_default, `${key}_other`) === void 0 ? `Missing message: ${key}` : `Missing parameter count for message ${key}`);
    return key;
  }
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, name) => {
    if (Object.hasOwn(params, name)) return String(params[name]);
    missing(`Missing parameter ${name} for message ${key}`);
    return placeholder;
  });
}
var label = (locale, kind, id) => translate(locale, `${kind}.${id}`);
var hasMessage = (locale, key) => find(catalogs[locale], key) !== void 0;
function canRender(key, params) {
  const template = find(en_default, key);
  return template !== void 0 && [...template.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].every(([, name]) => params !== void 0 && Object.hasOwn(params, name));
}
var scoped = (locale, prefix) => (key, params = {}) => render(locale, `${prefix}.${key}`, params);
function render(locale, key, params = {}) {
  const flat = {};
  for (const [name, value] of Object.entries(params)) flat[name] = Array.isArray(value) ? value.map((role) => label(locale, "role", role)).join(", ") : value;
  return translate(locale, key, flat);
}
function languageFor(signal) {
  const value = String(signal ?? "").trim().toLowerCase();
  return /^es(?:[-_.@]|$)/.test(value) || /^(?:spanish|español|espanol)(?!\p{L})/u.test(value) ? "es" : "en";
}
function languageFrom(signals2) {
  return languageFor(signals2.find((value) => value?.trim()));
}

// src/core/linear-match.ts
var lineBreak = /[\n\r\u2028\u2029]/;
var lineBreaks = new RegExp(lineBreak.source, "g");
var before = "(?<![\\p{L}\\p{N}\\p{M}_])";
var after = "(?![\\p{L}\\p{N}\\p{M}_])";
var addedForms = "DEBER(?:\xC1|A\\u0301)N|DEBER(?:\xC1|A\\u0301)|DEBEN";
var obligatory = new RegExp(`${before}(?:MUST|SHALL|${addedForms}|DEBE)${after}`, "giu");
var addedModal = new RegExp(`${before}(?:${addedForms})${after}`, "giu");
var measurementPhrase = /(?:measured from|medid[oa] desde)/giu;
var hasMeasurementPhrase = new RegExp(measurementPhrase.source, "iu");
var term = (...alternatives) => alternatives.map((source) => new RegExp(source, "gi"));
function earliestEnd(alternatives, text, from, to) {
  let best = -1;
  for (const pattern of alternatives) {
    pattern.lastIndex = from;
    const match = pattern.exec(text);
    const end = match ? match.index + match[0].length : -1;
    if (match && end <= to && (best < 0 || end < best)) best = end;
  }
  return best;
}
function inOrder(text, from, to, first, ...rest) {
  let end = earliestEnd(first, text, from, to);
  for (const [gap, next] of rest) {
    if (end < 0) return false;
    end = earliestEnd(next, text, end + gap, to);
  }
  return end >= 0;
}
var anywhere = (text, first, ...rest) => text.split(lineBreak).some((segment) => inOrder(segment, 0, segment.length, first, ...rest));
var anyCharacter = term(".");
var e13 = /glossary|glosario|allowed values|valores permitidos|(?:means|significa):/i;
var e13Types = term("types:", "tipos:", "states:", "estados:");
var e13Separator = term("[,|]");
var e24 = /(?:Scenario|Escenario):/i;
var e24Given = term("GIVEN", "DADO");
var e24When = term("WHEN", "CUANDO");
var e24Then = term("THEN", "ENTONCES");
var e25Anchor = /^\s*(?:[-*]|[A-Z]+-\d)/i;
var e25Modal = term("MUST", "SHALL", "DEBE");
var e25Property = term("privacy", "personal data", "encrypt", "secret", "privacidad", "datos personales", "cifra", "secreto");
var e31 = /acceptance criteria|criterios de aceptación|success criteria|criterios de éxito|acceptance scenarios?|escenarios? de aceptación/i;
var e31Given = term("\\bgiven\\b", "\\bdado\\b", "\\bdada\\b");
var e31When = term("\\bwhen\\b", "\\bcuando\\b");
var e31Then = term("\\bthen\\b", "\\bentonces\\b");
var e33Test = term("test");
var e33Edge = term("invalid", "failure", "boundary", "edge");
var e33Prueba = term("prueba");
var e33Limit = term("inv\xE1lid", "fallo", "l\xEDmite");
var e33Given = term("GIVEN", "DADO");
var e33Invalid = term("invalid", "failure", "inv\xE1lid", "fallo");
var p11 = /no external dependencies|sin dependencias externas/i;
var p11Lead = term("dependenc", "dependencia", "assumption", "supuesto");
var p11Mark = term("[:\u2014-]");
var p14Lead = term("dependency", "provider", "API", "dependencia", "proveedor");
var p14Failure = term("fail", "timeout", "unavailable", "fall", "tiempo", "no disponible");
var p14Retry = term("retry", "reintento", "fallback");
var p14Limit = term("\\d", "limit", "l\xEDmite");
var signals = {
  "E1.3": (text) => e13.test(text) || anywhere(text, e13Types, [1, e13Separator]),
  "E2.4": (text) => e24.test(text) || anywhere(text, e24Given, [1, e24When], [1, e24Then]),
  "E2.5": (text) => {
    const anchor = e25Anchor.exec(text);
    if (!anchor) return false;
    const start = anchor[0].length;
    lineBreaks.lastIndex = start;
    const stop = lineBreaks.exec(text);
    return inOrder(text, start, stop ? stop.index : text.length, e25Modal, [0, e25Property]);
  },
  "E3.1": (text) => e31.test(text) || anywhere(text, e31Given, [1, e31When], [1, e31Then]),
  "E3.3": (text) => anywhere(text, e33Test, [0, e33Edge]) || anywhere(text, e33Prueba, [0, e33Limit]) || anywhere(text, e33Given, [0, e33Invalid]),
  "P1.1": (text) => p11.test(text) || anywhere(text, p11Lead, [0, p11Mark], [0, anyCharacter]),
  "P1.4": (text) => anywhere(text, p14Lead, [0, p14Failure]) || anywhere(text, p14Retry, [0, p14Limit])
};
var practiceSignals = Object.freeze(Object.assign(/* @__PURE__ */ Object.create(null), signals));
function trimTrailingSlashes(text) {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 47) end--;
  return text.slice(0, end);
}

// src/core/catalog.ts
var testFile = /(?:^|[\s|\x60(/])(?:tests?|__tests__)\/[^\s|\x60]+|\btest_[\w-]+\.py\b|\b[\w.-]+(?:_test|_spec|\.test|\.spec)\.\w+\b|\b\w+Tests?\.(?:cs|java|kt|swift)\b/;
var validationRow = new RegExp(String.raw`^(?=\s*\|)(?=.*\|\s*(?:\*\*|\x60)?[A-Z]{1,8}-\d+(?:\*\*|\x60)?\s*\|)(?=.*(?:${testFile.source}))`);
var anyCase = (source) => source.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
var dependencyVerb = String.raw`(?:${anyCase("depends on|depende de|requires|requiere")}).*(?:[A-Za-z]{1,8}-\d+|[Tt]\d+)`;
var dependencyField = String.raw`(?:^|[.;|(])\s*(?:[-*+]\s+)?(?:\*\*|_)?(?:${anyCase("dependencies|dependency|dependencias|dependencia|blocked by|bloqueado por")})(?:\*\*|_)?\s*:(?=(?<pad>(?:\*\*|_)?\s*))\k<pad>` + String.raw`(?![\s*_\x60(]*(?:${anyCase("none|nothing|no|n/a|not applicable|ninguna|ninguno|ning\xFAn|nada|sin")})(?![\p{L}\p{N}])|[\s*_]*[—–-])` + String.raw`(?:[^.\n]|\.(?=\S)){0,200}?\b(?:[A-Z]{1,8}-\d+|T\d+)\b`;
var s = ["spec"];
var p = ["plan"];
var t = ["tasks"];
var all = ["spec", "plan", "tasks", "instructions", "context"];
var PRACTICES = [
  { id: "E1.1", title: "Explicit clarification-seeking", roles: all, pattern: /NEEDS CLARIFICATION|PENDIENTE DE ACLARAR|open questions|decisiones pendientes|no unresolved|sin decisiones pendientes/i },
  { id: "E1.2", title: "Quantified and measurable requirements", supportable: true, roles: s },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "E1.3", title: "Bounded vocabulary and enumerations", roles: s, pattern: /glossary|glosario|allowed values|valores permitidos|(?:means|significa):|(?:types|tipos|states|estados):.+[,|]/i },
  { id: "E1.4", title: "Normative and structural consistency", supportable: true, roles: s },
  { id: "E1.5", title: "Scope and verification boundaries", roles: s, pattern: /out of scope|non-goals|fuera de alcance|exclusions|exclusiones|MUST NOT|NO DEBE/i },
  { id: "E2.1", title: "Atomic behavioral statements", supportable: true, roles: s },
  { id: "E2.2", title: "Singular architecture and design facts", roles: p, pattern: /^\s*(?:[-*]|[A-Z]+-\d+|\d+[.)]).*(?:component|module|service|módulo|componente|servicio)/i },
  { id: "E2.3", title: "Isolated risks, assumptions and edge cases", roles: all, pattern: /^\s*(?:[-*]|[A-Z]+-\d+).*\b(?:risk|assumption|edge case|riesgo|supuesto|caso límite)\b/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "E2.4", title: "Singular definitions and scenarios", roles: s, pattern: /(?:GIVEN|DADO).+(?:WHEN|CUANDO).+(?:THEN|ENTONCES)|(?:Scenario|Escenario):/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "E2.5", title: "Singular security and privacy properties", roles: s, pattern: /^\s*(?:[-*]|[A-Z]+-\d+).*(?:MUST|SHALL|DEBE).*(?:privacy|personal data|encrypt|secret|privacidad|datos personales|cifra|secreto)/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "E3.1", title: "Verification criteria and outcomes", roles: s, pattern: /acceptance criteria|criterios de aceptación|success criteria|criterios de éxito|acceptance scenarios?|escenarios? de aceptación|\b(?:given|dado|dada)\b.+\b(?:when|cuando)\b.+\b(?:then|entonces)\b/i },
  { id: "E3.2", title: "Validation methods", roles: all, pattern: new RegExp(String.raw`npm (?:run )?test|pytest|cargo test|dotnet test|python3? -m unittest|go test|node --test|bun test|deno test|make (?:test|check)|mvn test|(?:\.\/)?gradlew? test|verification method|método de verificación|manual check|comprobación manual|${validationRow.source}`, "i") },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "E3.3", title: "Verification coverage", roles: all, pattern: /test.*(?:invalid|failure|boundary|edge)|prueba.*(?:inválid|fallo|límite)|(?:GIVEN|DADO).*(?:invalid|failure|inválid|fallo)/i },
  { id: "E3.4", title: "Verification completion and readiness", roles: all, pattern: /definition of done|exit criteria|ready when|complete when|terminad[oa] cuando|criterios de salida|definición de terminado/i },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "P1.1", title: "Declared assumptions and dependencies", roles: all, pattern: /(?:dependenc|dependencia|assumption|supuesto).*[:—-].+|no external dependencies|sin dependencias externas/i },
  { id: "P1.2", title: "Explicit constraints and scope", roles: s, pattern: /constraint|restricción|out of scope|fuera de alcance|MUST NOT|NO DEBE/i },
  { id: "P1.3", title: "Requirement-level dependency traceability", roles: ["plan", "tasks"], pattern: new RegExp(`${dependencyVerb}|${dependencyField}`, "u") },
  // Evaluated by practiceSignals in linear-match.ts, not by this pattern; keep both in sync (tests/linear-match.test.ts compares them).
  { id: "P1.4", title: "Dependency verification and failure handling", roles: all, pattern: /(?:dependency|provider|API|dependencia|proveedor).*(?:fail|timeout|unavailable|fall|tiempo|no disponible)|(?:retry|reintento|fallback).*(?:\d|limit|límite)/i },
  { id: "P2.1", title: "Functional and user requirement coverage", roles: s },
  { id: "P2.2", title: "Exceptional behavior and scope definition", roles: s, pattern: /invalid|failure|empty|boundary|edge case|inválid|fallo|vacío|caso límite/i },
  { id: "P2.3", title: "Operational and quality constraints", roles: s, pattern: /NFR-\d+|\bRNF-\d+\b|non-functional|no funcional|availability|accessibility|observability|disponibilidad|accesibilidad|observabilidad/i },
  { id: "P2.4", title: "Dependency and delivery planning", roles: ["plan", "tasks"], pattern: /milestone|release|delivery|hito|entrega|phase|fase/i },
  { id: "P2.5", title: "Completeness management", roles: all, pattern: /open questions|decisiones pendientes|NEEDS CLARIFICATION|PENDIENTE DE ACLARAR|no unresolved|sin decisiones pendientes/i },
  { id: "I1.1", title: "Standardized document structure", supportable: true, roles: all, pattern: /^#{1,3}\s+\S+/i },
  { id: "I1.2", title: "Stable unique requirement identifiers", supportable: true, roles: s },
  { id: "I1.3", title: "Explicit template declaration", roles: all, pattern: /(?:schema|template|format|plantilla|formato|esquema)\s*[:=]\s*\S+/i },
  { id: "I2.1", title: "Shared terminology", roles: all, pattern: /glossary|glosario|terminology|terminología|domain terms|términos del dominio/i },
  { id: "I2.2", title: "Uniform identifiers and notation", supportable: true, roles: s },
  { id: "I2.3", title: "Cross-artifact alignment", roles: ["spec", "plan", "tasks"] },
  { id: "I2.4", title: "Consistent organization", roles: ["spec", "plan", "tasks"], pattern: /^#{1,3}\s+(?:Overview|Purpose|Requirements|Verification|Resumen|Objetivo|Requisitos|Verificación)/i },
  { id: "I3.1", title: "Structured document organization", roles: all, pattern: /^#{1,3}\s+\S+/i },
  { id: "I3.2", title: "Cross-document navigation", roles: ["spec", "plan", "tasks"], pattern: /\[[^\]]+\]\([^)]*\.md(?:#[^)]*)?\)/i },
  { id: "I3.3", title: "Comprehension support", roles: s, pattern: /purpose|problem statement|example|user story|objetivo|propósito|problema|ejemplo|historia de usuario/i },
  { id: "C1.1", title: "Behavioral product specification", supportable: true, roles: s },
  { id: "C1.2", title: "Separation of product and project concerns", roles: ["spec", "plan", "tasks"] },
  { id: "C1.3", title: "Traceable transition to implementation", supportable: true, roles: ["spec", "tasks"] },
  { id: "C2.1", title: "Technical context and foundations", supportable: true, roles: p, pattern: /technical context|architecture|tech stack|contexto técnico|arquitectura|tecnologías/i },
  { id: "C2.2", title: "Task organization", supportable: true, roles: t, pattern: /^\s*[-*]\s+\[[ x]\]\s+\S+/i },
  { id: "C2.3", title: "Requirements-to-implementation traceability", supportable: true, roles: ["spec", "tasks"] },
  { id: "C2.4", title: "Data models and evolution", roles: p, pattern: /data model|interface\s+\w+|schema|migration|modelo de datos|contrato|migración/i }
].map((def) => ({ ...def, fix: render("en", `fix.${def.id}`) }));

// src/core/line-start.ts
var spanishFamilies = "RF|RNF";
var idFamilies = `FR|NFR|REQ|R|${spanishFamilies}`;
var requirementId = new RegExp(String.raw`\b(?:${idFamilies})-\d+\b`, "gi");
var leadingId = new RegExp(String.raw`(?:${idFamilies})-\d+(?!\.\d)\b`, "iy");
var recognizedFamily = new RegExp(String.raw`^(?:${idFamilies})-\d`, "i");
var namespacedFamily = new RegExp(String.raw`-(?:${idFamilies})-\d+(?:\.\d+)*$`, "i");

// src/core/references.ts
var spanishRangeStart = new RegExp(String.raw`(?:${spanishFamilies})-\d+$`, "i");
var rangePattern = (prefixes, flags = "", edge = "A-Za-z0-9-") => new RegExp(
  `(?<![${edge}])(${prefixes})(\\d+)(?:(?:[ \\t]+(?:to|a)[ \\t]+|[ \\t]*(?:\\.\\.|\u2013|-)[ \\t]*)\\1(\\d+)|[ \\t]*(?:\\.\\.|\u2013)[ \\t]*(\\d+))(?![${edge}]|\\.\\d)`,
  "g" + flags
);

// src/core/analyze.ts
var requirementIdTest = new RegExp(requirementId.source, "i");
var spanishId = new RegExp(String.raw`\b(?:${spanishFamilies})-\d+\b`, "gi");
var spanishIdTest = new RegExp(spanishId.source, "i");
var monthItem = (name) => `(?:${name}|\`${name}\`|"${name}"|'${name}'|\u201C${name}\u201D|\u2018${name}\u2019)`;
var monthEnumerationMay = new RegExp(
  `(?<![\\p{L}\\p{N}\\p{M}_])(${monthItem("Apr(?:il)?")}[ \\t]*,[ \\t]*)${monthItem("May")}([ \\t]*,[ \\t]*${monthItem("Jun(?:e)?")})(?![\\p{L}\\p{N}\\p{M}_])`,
  "giu"
);
var idPrefix = new RegExp(String.raw`\b(?:${idFamilies})-\d+\s*:?`, "gi");
var idRange = rangePattern(`(?:${idFamilies})-`, "i", "A-Za-z0-9_-");
var criterionRange = rangePattern("SC-", "i", "A-Za-z0-9_-");
var vagueTerms = /\b(fast|quickly|easily|user-friendly|scalable|etc\.?|as needed|rápid[oa]s?|fácilmente|amigable|escalable|etcétera|cuando sea necesario)\b/giu;
var unboundedWording = new RegExp(vagueTerms.source, "iu");
var verbFormS = String.raw`\w*[^\Wsui]s`;
var pronounCues = [
  "must|shall|should|may|might|can|cannot|could|will|won|would",
  // modals (H85, H85-2)
  "is|was|are|were|be|been|being|has|had|have|does|did|do",
  // auxiliaries
  "also|only|never|always|then|now|still|not|alone|itself|\\w+ly",
  // adverbs
  "and|or|but|in|on|at|for|with|by|of|to|from|as|if|when|because|so",
  // prepositions and conjunctions (H85-1)
  `made|led|meant|became|took|gave|kept|${verbFormS}|\\w+ed`
  // verb forms
].join("|");
var pronounNext = new RegExp(String.raw`^(?:\s*(?:$|[.,;:!?)—–-])|['’](?:s|ll|d)\b|\s+\w+n['’]t\b|\s+(?:${pronounCues})\b)`, "i");
var roleSubject = (keywords, determiners, roles, verb, pluralNoun) => ({
  verb,
  pluralNoun,
  start: new RegExp(String.raw`(?:(?:\*\*|__)?(?:${keywords})(?:\*\*|__)?\s+)?(?:(?:${determiners})\s+)?(?:${roles})\s+([\p{L}'’]+)`, "iuy"),
  inner: new RegExp(String.raw`(?<![\p{L}\p{N}_'’-])(?:${determiners})\s+(?:${roles})\s+([\p{L}'’]+)`, "giu")
});
var englishVerb = new RegExp(String.raw`^(?:must|shall|should|may|might|can|cannot|could|will|would|is|are|has|have|does|do|\p{L}+n['’]t|(?!(?:as|was)$)${verbFormS})$`, "iu");
var spanishVerb = /^(?!(?:a|ante|contra|de|desde|durante|entre|hacia|hasta|mediante|para|sobre)$)(?:debe|deben|deberá|deberán|puede|pueden|podrá|podrán|es|son|está|están|tiene|tienen|ha|han|\p{L}*(?:a|e|an|en))$/iu;
var english = roleSubject(
  "given|when|then|and|but",
  "the|a|an|each|every|any",
  "(?:developer|operator|maintainer|reviewer|administrator|admin|owner|engineer|author|contributor|approver|auditor|analyst)s?",
  englishVerb,
  true
);
var spanish = roleSubject(
  "dado(?:\\s+que)?|cuando|entonces|y",
  "el|la|los|las|un|una|cada",
  "(?:desarrollador|operador|mantenedor|revisor|administrador|colaborador|aprobador|autor|auditor)(?:a|es|as)?|(?:propietari|due\xF1|ingenier)(?:o|a|os|as)|analistas?",
  spanishVerb,
  false
);
var behaviorActor = new RegExp(String.raw`(?<![\p{L}\p{N}\p{M}_])(?:${[
  "(?:users?|visitors?|customers?|actors?|admins?|administrators?|operators?|developers?|reviewers?|maintainers?|authors?|owners?|members?|readers?|clients?|systems?|applications?|apps?|services?|servers?|apis?|clis?|tools?|platforms?|engines?|agents?)",
  "(?:usuari[oa]s?|visitantes?|clientes?|actor(?:es)?|administrador(?:a|es|as)?|operador(?:a|es|as)?|desarrollador(?:a|es|as)?|revisor(?:a|es|as)?|mantenedor(?:es)?|autor(?:a|es|as)?|propietari[oa]s?|miembros?|lectores?|lector|sistemas?|aplicaci[o\xF3]n(?:es)?|servicios?|servidor(?:es)?|herramientas?|plataformas?|motor(?:es)?|agentes?)"
].join("|")})(?![\p{L}\p{N}\p{M}_])`, "iu");
var SUPPORTABLE = new Set(PRACTICES.filter((p2) => p2.supportable).map((p2) => p2.id));

// src/core/confirmation.ts
var isShown = (c) => c.state !== "outside";

// src/core/presentation.ts
var OPEN_DECISION = "P2.5.open-decision";
function workbenchUrl(url) {
  const parsed = new URL(url);
  if (parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]") parsed.hostname = "localhost";
  return parsed.toString();
}
var titleLine = (version, name) => `SpecTorque ${version}` + (name ? ` \xB7 ${name}` : "");
function dimensionSegments(score) {
  const tenths = Math.min(30, Math.max(0, Math.round(score * 10)));
  return { signal: Math.min(tenths, 20) / 10, verified: Math.max(tenths - 20, 0) / 10, missing: (30 - tenths) / 10 };
}
var BAR = { signal: "\u2593", verified: "\u2588", confirmed: "\u25A4", missing: "\u2591" };
var CELLS = 5;
var cells = (tenths) => Math.round(tenths * CELLS / 10);
function dimensionBar(score, confirmed = 0) {
  const { signal, verified } = dimensionSegments(score);
  const signalCells = Math.round(signal * CELLS), verifiedCells = Math.round(verified * CELLS);
  if (confirmed <= 0) return BAR.signal.repeat(signalCells) + BAR.verified.repeat(verifiedCells) + BAR.missing.repeat(3 * CELLS - signalCells - verifiedCells);
  const confirmedCells = Math.min(3 * CELLS - signalCells - verifiedCells, Math.max(1, cells(Math.round(score * 10) + Math.round(confirmed * 10)) - signalCells - verifiedCells));
  return BAR.signal.repeat(signalCells) + BAR.verified.repeat(verifiedCells) + BAR.confirmed.repeat(confirmedCells) + BAR.missing.repeat(3 * CELLS - signalCells - verifiedCells - confirmedCells);
}
function creditSegments(automatic, score) {
  const { signal, verified } = dimensionSegments(automatic);
  const confirmed = (Math.round(score * 10) - Math.round(automatic * 10)) / 10;
  return { signal, verified, confirmed, missing: dimensionSegments(score).missing };
}
var hasConfirmations = (credit) => Array.isArray(credit?.records) && credit.records.some(isShown);
var showsCredit = (credit) => Boolean(credit?.problem) || hasConfirmations(credit);
var dimensionsLine = (a) => a.dimensions.map((d) => d.id + " " + (d.score == null ? "\u2014" : d.score + "/3")).join("   ");
function presentation(locale = "en") {
  let view = views.get(locale);
  if (!view) views.set(locale, view = build(locale));
  return view;
}
function build(locale) {
  const text = scoped(locale, "presentation");
  const renders = (keys, params) => locale !== "en" && keys.every((key) => canRender(key, params));
  const findingRenders = (f) => Boolean(f.code) && renders([`finding.${f.code}.message`, `finding.${f.code}.suggestion`], f.params);
  const findingPart = (f, part) => findingRenders(f) ? render(locale, `finding.${f.code}.${part}`, f.params) : f[part];
  const practiceRenders = (p2) => Boolean(p2.reasonCode?.startsWith("reason.")) && renders([p2.reasonCode], p2.reasonParams) && renders([`fix.${p2.id}`]);
  const LABELS2 = {
    selectScope: text("labels.selectScope"),
    selectFinding: text("labels.selectFinding"),
    allDocuments: text("labels.allDocuments"),
    changed: text("labels.changed"),
    folder: text("labels.folder"),
    other: text("labels.other"),
    reviewChange: text("labels.reviewChange"),
    applyChange: text("labels.applyChange"),
    rejectProposal: text("labels.rejectProposal"),
    filterFeatures: text("labels.filterFeatures"),
    backToFindings: text("labels.backToFindings"),
    done: text("labels.done"),
    applyToFile: text("labels.applyToFile"),
    keepUnchanged: text("labels.keepUnchanged"),
    allFindings: text("labels.allFindings")
  };
  const findingText = (f) => findingPart(f, "message");
  const findingSuggestion = (f) => findingPart(f, "suggestion");
  const scoreText2 = (a, credit) => a.summary.score === null ? text("incomplete") : hasConfirmations(credit) && credit.total !== null ? text("creditScore", { score: credit.total.toFixed(1), maximum: a.summary.maximum, automatic: a.summary.score.toFixed(1), confirmed: credit.confirmed.toFixed(1), reachable: String(a.summary.reachable) }) : text("score", { score: a.summary.score, maximum: a.summary.maximum, reachable: String(a.summary.reachable) });
  const legend = (parts) => parts.map((part) => BAR[part] + " " + text(`segment.${part}`)).join(" \xB7 ");
  const barLegend = legend(["signal", "verified", "missing"]), creditLegend = legend(["signal", "verified", "confirmed", "missing"]);
  const segmentsText = (score, confirmed = 0) => {
    if (confirmed <= 0) {
      const s3 = dimensionSegments(score);
      return text("segments", { signal: s3.signal.toFixed(1), verified: s3.verified.toFixed(1), missing: s3.missing.toFixed(1) });
    }
    const s2 = creditSegments(score, score + confirmed);
    return text("segmentsConfirmed", { signal: s2.signal.toFixed(1), verified: s2.verified.toFixed(1), confirmed: s2.confirmed.toFixed(1), missing: s2.missing.toFixed(1) });
  };
  const confirmationState = (state) => text(`confirmations.state.${state}`);
  const confirmationProblem = (credit) => text("confirmations.problem", { reason: credit.problem ?? "" });
  const confirmationLine = (c) => text("confirmations.record", { practice: c.practiceId, state: confirmationState(c.state), reviewer: c.reviewer, date: c.confirmedAt.slice(0, 10), revision: c.revision.slice(0, 8) });
  const shown = (credit) => credit.records.filter(isShown);
  const confirmationLines = (credit) => !showsCredit(credit) ? [] : [
    text("confirmations.heading"),
    ...credit.problem ? [confirmationProblem(credit)] : [],
    ...shown(credit).map(confirmationLine)
  ];
  function findingCard2(a, index, evidence = a.findings[index]?.evidence[0]) {
    const finding = a.findings[index];
    if (!finding) return [];
    return [
      text("findingHeading", { n: index + 1, total: a.findings.length, practice: finding.practiceId, severity: severityName(finding.severity) }),
      ...evidence ? [`${evidence.path}:${evidence.line}`] : [],
      findingText(finding),
      ...evidence ? [text("evidence", { text: evidence.text })] : [],
      text("fix", { suggestion: findingSuggestion(finding) })
    ];
  }
  const dimensionShare = (d, credit) => {
    const score = hasConfirmations(credit) ? credit.dimensions.find((c) => c.id === d.id)?.score ?? d.score : d.score;
    return { score, confirmed: d.score === null || score === null ? 0 : (Math.round(score * 10) - Math.round(d.score * 10)) / 10 };
  };
  function dimensionLines(a, credit) {
    const titles = a.dimensions.map((d) => title("dimension", d.id, d.title));
    const width = Math.max(26, ...titles.map((t2) => t2.length));
    return a.dimensions.map((d, i) => {
      const { score, confirmed } = dimensionShare(d, credit);
      return `${d.id.padEnd(3)} ${titles[i].padEnd(width)} ${d.score == null || score == null ? text("notAssessed") : `${dimensionBar(d.score, confirmed)} ${score}/3`}`;
    });
  }
  const severityName = (value) => hasMessage(locale, `report.severity.${value}`) ? render(locale, `report.severity.${value}`) : value;
  const title = (kind, id, stored) => locale !== "en" && hasMessage(locale, `${kind}.${id}`) ? label(locale, kind, id) : stored;
  return {
    DISCLAIMER: text("disclaimer"),
    /** The fixed vocabulary every host uses for its scope, finding and proposal controls. */
    LABELS: LABELS2,
    replacementLabel: (line) => text("replacement", { line }),
    /** A feature's label in a scope selector: its ID, prefixed with "Other · " when it has no known layout. */
    featureLabel: (feature) => (feature.layout ? "" : LABELS2.other) + feature.id,
    titleLine,
    /** "20/30 (highest reachable 20)" (#125). */
    scoreText: scoreText2,
    /** "15/30 (highest reachable 20) · 13 findings · 0 recognized decision markers · engine 0.1.9". */
    summaryLine: (a, credit) => [scoreText2(a, credit), text("findings", { count: a.findings.length }), text("decisions", { count: a.decisions.length }), text("engine", { version: a.engineVersion })].join(" \xB7 "),
    dimensionsLine,
    dimensionLines,
    /** "▓ signal · █ verified · ░ missing", the key under the dimension bars. */
    barLegend,
    /** The key under the dimension bars: the confirmed one only when the bars draw a person's confirmations. */
    legendFor: (credit) => hasConfirmations(credit) ? creditLegend : barLegend,
    /** "▓ signal · █ verified · ▤ confirmed · ░ missing": the key when a person's confirmations are drawn (#216). */
    creditLegend,
    /** The segment names, for a graphical bar's legend. */
    segmentNames: { signal: text("segment.signal"), verified: text("segment.verified"), confirmed: text("segment.confirmed"), missing: text("segment.missing") },
    /** "signal 2.0 · verified 0.4 · missing 0.6", a bar's segments in words, for assistive technology and exports; with `confirmed` points a person added to the automatic `score`, "… · confirmed 0.4 · …". */
    segmentsText,
    confirmationLine,
    confirmationLines,
    confirmationState,
    confirmationProblem,
    dimensionShare,
    /** The confirmations that belong to this scope: one that cites a document outside it is not shown. */
    shownConfirmations: shown,
    findingCard: findingCard2,
    /** A finding as one compact list entry: "Finding 2 of 13 · I1.2 · warning · specs/a/spec.md:5". */
    findingChoice(a, index) {
      const [heading, location] = findingCard2(a, index);
      const evidence = a.findings[index]?.evidence[0];
      return heading + (evidence ? " \xB7 " + location : "");
    },
    /** A finding's message and suggestion in this locale. */
    findingText,
    findingSuggestion,
    /** A practice's reason and suggestion in this locale; a pre-98b record keeps its stored English. */
    reasonText: (p2) => practiceRenders(p2) ? render(locale, p2.reasonCode, p2.reasonParams) : p2.reason,
    // A practice suggestion has no code of its own: `fix.<id>` is used only for records whose reason code renders (98b+).
    suggestionText: (p2) => practiceRenders(p2) ? render(locale, `fix.${p2.id}`) : p2.suggestion,
    /** The workbench card for an open decision: a finding the engine does not emit, coded `P2.5.open-decision`. */
    decisionFinding: (evidence, index) => ({
      id: "decision-" + index,
      practiceId: "P2.5",
      dimension: "P2",
      severity: "info",
      code: OPEN_DECISION,
      params: {},
      message: render("en", `finding.${OPEN_DECISION}.message`),
      suggestion: render("en", `finding.${OPEN_DECISION}.suggestion`),
      evidence: [evidence],
      source: "rule"
    }),
    workbenchUrl,
    /** "Workbench: http://localhost:PORT/ — opens on <feature or changed set>". */
    workbenchLine: (url, opensOn) => opensOn ? text("workbenchOpensOn", { url: workbenchUrl(url), scope: opensOn }) : text("workbench", { url: workbenchUrl(url) }),
    /** Why a scope selector does not offer All documents (#190). */
    allUnavailable: (total, limit) => text("allUnavailable", { total, limit }),
    /** "3 of 90 features match «pay»", for a filtered scope selector. */
    featureMatches: (shown2, total, filter) => text("featureMatches", { shown: shown2, total, filter }),
    /** "last: <finding choice>", so a returning findings list says where the reviewer was. */
    lastFinding: (finding) => text("lastFinding", { finding }),
    /** "Apply this change to specs/a/spec.md:5?", the apply-or-keep decision's title. */
    applyTo: (location) => text("applyTo", { location }),
    /** The full current line next to a replacement field that may be too narrow to show it. */
    currentLine: (line, value) => text("currentLine", { line, text: value }),
    /** "Filter findings (52 of 56)". */
    findingFilterLabel: (shown2, total) => text("findingFilter", { shown: shown2, total }),
    /**
     * Finding filter options: all findings, then each practice, severity and file with its count.
     * Values: 'all', 'p:<practice>', 's:<severity>' or 'f:<path>'; `findingMatches` reads them.
     */
    findingFilters(a) {
      const byName = (x, y) => x < y ? -1 : x > y ? 1 : 0;
      const counts = (key, order = byName) => {
        const seen = /* @__PURE__ */ new Map();
        for (const f of a.findings) {
          const k = key(f);
          if (k !== void 0) seen.set(k, (seen.get(k) ?? 0) + 1);
        }
        return [...seen].sort(([x], [y]) => order(x, y));
      };
      const rank = (severity) => ["error", "warning", "info"].indexOf(severity);
      return [
        { value: "all", label: `${LABELS2.allFindings} (${a.findings.length})` },
        ...counts((f) => f.practiceId).map(([practice, count]) => ({ value: "p:" + practice, label: text("byPractice", { practice, count }) })),
        ...counts((f) => f.severity, (x, y) => rank(x) - rank(y)).map(([severity, count]) => ({ value: "s:" + severity, label: text("bySeverity", { severity: severityName(severity), count }) })),
        ...counts((f) => f.evidence[0]?.path).map(([path, count]) => ({ value: "f:" + path, label: text("byFile", { path, count }) }))
      ];
    },
    /** "not assessed", for a dimension without a score. */
    notAssessed: text("notAssessed"),
    /** A dimension or practice title: English keeps the stored one; another language names an ID it knows. */
    title
  };
}
var views = /* @__PURE__ */ new Map();
var english2 = presentation("en");
var { DISCLAIMER, LABELS, featureLabel, scoreText, summaryLine, findingCard, findingChoice, workbenchLine, findingFilters } = english2;
function findingMatches(finding, filter) {
  const value = filter.slice(2);
  return filter.startsWith("p:") ? finding.practiceId === value : filter.startsWith("s:") ? finding.severity === value : filter.startsWith("f:") ? finding.evidence[0]?.path === value : true;
}

// src/core/host-scope.ts
function scopeArgs(scope) {
  return scope.kind === "feature" ? ["--feature", scope.id] : scope.kind === "path" ? ["--path", scope.path] : scope.kind === "changed" ? ["--changed", ...scope.base ? ["--base", scope.base] : []] : [];
}
function workbenchScope(scope) {
  return scope?.kind === "feature" || scope?.kind === "changed" ? scope : { kind: "all" };
}
function scopeLabel(scope, language = "en") {
  if (!scope) return "not selected";
  const { LABELS: LABELS2 } = presentation(language);
  return scope.kind === "all" ? LABELS2.allDocuments : scope.kind === "feature" ? scope.id : scope.kind === "path" ? LABELS2.folder + scope.path : LABELS2.changed + (scope.base ? ` (vs ${scope.base})` : "");
}
function scopeValue(scope) {
  return !scope ? "" : scope.kind === "feature" ? "f:" + scope.id : scope.kind === "path" ? "p:" + scope.path : scope.kind === "changed" && scope.base ? "c:" + scope.base : scope.kind;
}
function choiceScope(value) {
  return value === "all" ? { kind: "all" } : value === "changed" ? { kind: "changed" } : value.startsWith("c:") ? { kind: "changed", base: value.slice(2) } : value.startsWith("p:") ? { kind: "path", path: value.slice(2) } : { kind: "feature", id: value.replace(/^f:/, "") };
}
export {
  BAR,
  DISCLAIMER,
  LABELS,
  choiceScope,
  creditSegments,
  dimensionBar,
  dimensionSegments,
  dimensionsLine,
  featureLabel,
  findingCard,
  findingChoice,
  findingFilters,
  findingMatches,
  hasConfirmations,
  languageFor,
  languageFrom,
  presentation,
  scopeArgs,
  scopeLabel,
  scopeValue,
  scoreText,
  showsCredit,
  summaryLine,
  titleLine,
  trimTrailingSlashes,
  workbenchLine,
  workbenchScope,
  workbenchUrl
};
