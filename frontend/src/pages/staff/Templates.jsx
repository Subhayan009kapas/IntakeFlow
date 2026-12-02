import { Fragment, useEffect, useState } from "react";
import { apiFetch } from "../../api/client";

// Avoid crypto.randomUUID(): it throws on plain http://IP (not a secure context).
const emptyItem = () => ({
  key: `item-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  title: "",
  instructions: "",
  item_type: "file",
  required: true,
});

const TYPE_LABELS = {
  file: "File",
  text: "Text",
};

export default function Templates() {
  const [templates, setTemplates] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState([emptyItem()]);
  const [expandedId, setExpandedId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  async function loadTemplates() {
    const data = await apiFetch("/templates");
    setTemplates(data);
    setSelectedIds(new Set());
  }

  useEffect(() => {
    loadTemplates()
      .catch((err) => setError(err.message || "Could not load templates"))
      .finally(() => setLoaded(true));
  }, []);

  function updateItem(index, field, value) {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    );
  }

  function addItem() {
    setItems((current) => [...current, emptyItem()]);
  }

  function removeItem(index) {
    setItems((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  function resetBuilder() {
    setEditingId("");
    setName("");
    setDescription("");
    setItems([emptyItem()]);
  }

  function startEdit(template) {
    const documents = [...(template.items || [])].sort((a, b) => a.sort_order - b.sort_order);
    setEditingId(template.id);
    setExpandedId("");
    setName(template.name);
    setDescription(template.description || "");
    setItems(
      documents.length > 0
        ? documents.map((item) => ({
            key: item.id,
            title: item.title,
            instructions: item.instructions || "",
            item_type: item.item_type,
            required: item.required,
          }))
        : [emptyItem()],
    );
    setError("");
    setNotice("");
    requestAnimationFrame(() => {
      document.getElementById(`template-edit-${template.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    const documents = items.filter((item) => item.title.trim());
    if (documents.length === 0) {
      setError("Add at least one document.");
      return;
    }
    const body = {
      name,
      description: description || null,
      items: documents.map((item, index) => ({
        title: item.title.trim(),
        instructions: item.instructions.trim() || null,
        item_type: item.item_type,
        required: item.required,
        sort_order: index,
      })),
    };
    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/templates/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        setNotice("Template updated. Requests already created keep their checklist.");
      } else {
        await apiFetch("/templates", {
          method: "POST",
          body: JSON.stringify(body),
        });
        setNotice("Template saved. Assign it to a client from Requests.");
      }
      resetBuilder();
      await loadTemplates();
    } catch (err) {
      setError(err.message || "Could not save template");
    } finally {
      setSaving(false);
    }
  }

  function toggleOne(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelectedIds((current) => {
      const every = templates.every((template) => current.has(template.id));
      return every ? new Set() : new Set(templates.map((template) => template.id));
    });
  }

  function handleDeleteSelected() {
    const chosen = templates.filter((template) => selectedIds.has(template.id));
    if (chosen.length === 0) return;
    setPendingDelete(chosen);
  }

  function closeDeleteDialog() {
    if (deleting) return;
    setPendingDelete(null);
  }

  useEffect(() => {
    if (!pendingDelete) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape") closeDeleteDialog();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDelete, deleting]);

  async function confirmDelete() {
    const chosen = pendingDelete || [];
    if (chosen.length === 0) return;
    setError("");
    setNotice("");
    setDeleting(true);
    try {
      for (const template of chosen) {
        await apiFetch(`/templates/${template.id}`, { method: "DELETE" });
        if (expandedId === template.id) setExpandedId("");
        if (editingId === template.id) resetBuilder();
      }
      setPendingDelete(null);
      await loadTemplates();
    } catch (err) {
      setError(err.message || "Could not delete template");
      setPendingDelete(null);
      await loadTemplates();
    } finally {
      setDeleting(false);
    }
  }

  function renderBuilderFields(idPrefix) {
    return (
      <>
        <div className="builder-grid">
          <label className="field" htmlFor={`${idPrefix}_name`}>
            Name
            <input
              id={`${idPrefix}_name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Tax documents"
              required
            />
          </label>
          <label className="field" htmlFor={`${idPrefix}_description`}>
            Description
            <input
              id={`${idPrefix}_description`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional note for your team"
            />
          </label>
        </div>

        <div className="builder-items">
          {items.map((item, index) => (
            <div className="item-editor" key={item.key}>
              <label className="field" htmlFor={`${idPrefix}_title_${index}`}>
                Document
                <input
                  id={`${idPrefix}_title_${index}`}
                  value={item.title}
                  onChange={(event) => updateItem(index, "title", event.target.value)}
                  placeholder="Passport"
                  required
                />
              </label>
              <label className="field" htmlFor={`${idPrefix}_type_${index}`}>
                Answer
                <select
                  id={`${idPrefix}_type_${index}`}
                  value={item.item_type}
                  onChange={(event) => updateItem(index, "item_type", event.target.value)}
                >
                  <option value="file">File upload</option>
                  <option value="text">Text answer</option>
                </select>
              </label>
              <label className="field" htmlFor={`${idPrefix}_instructions_${index}`}>
                Instructions
                <input
                  id={`${idPrefix}_instructions_${index}`}
                  value={item.instructions}
                  onChange={(event) => updateItem(index, "instructions", event.target.value)}
                  placeholder="Optional"
                />
              </label>
              <label className="check-field" htmlFor={`${idPrefix}_required_${index}`}>
                <input
                  id={`${idPrefix}_required_${index}`}
                  type="checkbox"
                  checked={item.required}
                  onChange={(event) => updateItem(index, "required", event.target.checked)}
                />
                Required
              </label>
              <button
                className="btn btn-secondary btn-small"
                type="button"
                onClick={() => removeItem(index)}
                disabled={items.length === 1}
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="builder-actions">
          <button className="btn btn-secondary" type="button" onClick={addItem}>
            Add document
          </button>
          <div className="list-actions">
            {editingId && (
              <button className="btn btn-secondary" type="button" onClick={resetBuilder} disabled={saving}>
                Cancel
              </button>
            )}
            <button className="btn" type="submit" disabled={saving}>
              {saving ? "Saving..." : editingId ? "Save changes" : "Save template"}
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <section>
      <header className="page-header">
        <h1>Templates</h1>
        <p className="muted">
          A template is a reusable checklist. Assigning it copies the documents onto that client.
        </p>
      </header>

      {!editingId && (
        <form className="panel builder" id="template-builder" onSubmit={handleSave}>
          <h2>New template</h2>
          {renderBuilderFields("template")}
        </form>
      )}

      {editingId && (
        <p className="muted edit-note">
          Editing a template below. Saving updates that template only. Requests already created keep
          their checklist.
        </p>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p className="notice">{notice}</p>}

      <div className="list-bar">
        <p className="result-meta">
          {loaded ? `${templates.length} template${templates.length === 1 ? "" : "s"}` : "Loading templates…"}
          {selectedIds.size > 0 ? ` · ${selectedIds.size} selected` : ""}
        </p>
        <button
          className="btn btn-danger"
          type="button"
          onClick={handleDeleteSelected}
          disabled={deleting || selectedIds.size === 0}
        >
          {deleting ? "Deleting..." : "Delete"}
        </button>
      </div>

      <div className="panel">
        {!loaded ? (
          <p className="empty">Loading templates…</p>
        ) : templates.length === 0 ? (
          <p className="empty">No templates yet. Save one above, then assign it from Requests.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th className="select-col">
                  <input
                    className="row-check"
                    type="checkbox"
                    aria-label="Select all templates"
                    checked={templates.length > 0 && templates.every((template) => selectedIds.has(template.id))}
                    onChange={toggleAll}
                  />
                </th>
                <th>Template</th>
                <th>Documents</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {templates.map((template) => {
                const open = expandedId === template.id;
                const isEditing = editingId === template.id;
                const documents = [...(template.items || [])].sort(
                  (a, b) => a.sort_order - b.sort_order,
                );
                return (
                  <Fragment key={template.id}>
                    <tr
                      className={[
                        selectedIds.has(template.id) ? "is-selected" : "",
                        isEditing ? "is-editing" : "",
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined}
                    >
                      <td className="select-col">
                        <input
                          className="row-check"
                          type="checkbox"
                          aria-label={`Select ${template.name}`}
                          checked={selectedIds.has(template.id)}
                          onChange={() => toggleOne(template.id)}
                        />
                      </td>
                      <td>
                        {template.name}
                        {template.description && (
                          <span className="cell-sub">{template.description}</span>
                        )}
                      </td>
                      <td>{documents.length}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="btn btn-secondary btn-small"
                            type="button"
                            onClick={() => (isEditing ? resetBuilder() : startEdit(template))}
                          >
                            {isEditing ? "Close" : "Edit"}
                          </button>
                          <button
                            className="btn btn-secondary btn-small"
                            type="button"
                            onClick={() => setExpandedId(open ? "" : template.id)}
                            disabled={isEditing}
                          >
                            {open ? "Hide" : "Checklist"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isEditing && (
                      <tr className="detail-row edit-row" id={`template-edit-${template.id}`}>
                        <td colSpan={4}>
                          <form className="builder inline-builder" onSubmit={handleSave}>
                            <h2>Update template</h2>
                            <p className="muted edit-note">
                              Changes apply to this template only. Existing requests keep their
                              checklist.
                            </p>
                            {renderBuilderFields(`edit_${template.id}`)}
                          </form>
                        </td>
                      </tr>
                    )}
                    {open && !isEditing && (
                      <tr className="detail-row">
                        <td colSpan={4}>
                          <table>
                            <thead>
                              <tr>
                                <th>Document</th>
                                <th>Answer</th>
                                <th>Required</th>
                                <th>Instructions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {documents.map((item) => (
                                <tr key={item.id}>
                                  <td>{item.title}</td>
                                  <td>{TYPE_LABELS[item.item_type] || item.item_type}</td>
                                  <td>{item.required ? "Required" : "Optional"}</td>
                                  <td>{item.instructions || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {pendingDelete && (
        <div className="preview-backdrop" onMouseDown={closeDeleteDialog}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-template-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id="delete-template-title">
              Delete{" "}
              {pendingDelete.length === 1
                ? pendingDelete[0].name
                : `${pendingDelete.length} templates`}
              ?
            </h2>
            <p>
              Requests already sent keep their checklist. These templates cannot be used for new
              requests.
            </p>
            <div className="confirm-actions">
              <button className="btn btn-secondary" type="button" onClick={closeDeleteDialog} disabled={deleting}>
                Cancel
              </button>
              <button className="btn btn-danger" type="button" onClick={confirmDelete} disabled={deleting}>
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
