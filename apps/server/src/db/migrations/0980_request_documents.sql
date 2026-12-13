-- The documents, lectures, folders or courses she pointed at when leaving a request ("look at
-- these"), beside what the request is about: a JSON list of { nodeId, title, kind } as they were
-- named at that moment, or NULL when she chose none. A copy of the names, not a join: renaming,
-- moving or deleting one later never rewrites what an older request said.
ALTER TABLE requests ADD COLUMN documents TEXT;
