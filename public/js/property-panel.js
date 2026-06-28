const PropertyPanel = {
    container: null,
    currentPath: null,
    currentData: null,
    selectedChildren: new Set(),

    init(container) {
        this.container = container;
    },

    async show(path) {
        this.currentPath = path;
        this.selectedChildren.clear();
        this.container.innerHTML = '<p class="placeholder">Loading...</p>';

        try {
            const data = await API.getNode(path);
            if (data.error) {
                this.container.innerHTML = `<p class="placeholder">${data.error}</p>`;
                return;
            }

            this.currentData = data;
            this.render(data);
        } catch (err) {
            this.container.innerHTML = `<p class="placeholder">Error: ${err.message}</p>`;
        }
    },

    render(data) {
        const html = `
            <div class="node-tag">${data.tag}</div>
            <div class="node-path">${data.path}</div>

            ${this.renderAttributes(data.attributes)}

            ${data.text ? this.renderTextContent(data.text) : ''}

            ${Object.keys(data.childSummary).length > 0 ? this.renderChildSummary(data.childSummary) : ''}

            ${this.renderMergeSection(data)}

            <button class="btn-apply" onclick="PropertyPanel.applyChanges()">Apply Changes</button>
        `;

        this.container.innerHTML = html;

        if (data.tag === 'text:p') {
            this.loadChildrenForMerge();
        }
    },

    renderAttributes(attrs) {
        if (!attrs || Object.keys(attrs).length === 0) return '';

        const positionAttrs = [];
        const sizeAttrs = [];
        const otherAttrs = [];

        for (const [key, value] of Object.entries(attrs)) {
            if (key === 'svg:x' || key === 'svg:y') {
                positionAttrs.push({ key, value });
            } else if (key === 'svg:width' || key === 'svg:height') {
                sizeAttrs.push({ key, value });
            } else {
                otherAttrs.push({ key, value });
            }
        }

        let html = '';

        if (positionAttrs.length > 0) {
            html += `
                <div class="attr-group">
                    <div class="attr-group-title">Position</div>
                    ${positionAttrs.map(a => this.renderAttrInput(a.key, a.value, true)).join('')}
                </div>
            `;
        }

        if (sizeAttrs.length > 0) {
            html += `
                <div class="attr-group">
                    <div class="attr-group-title">Size</div>
                    ${sizeAttrs.map(a => this.renderAttrInput(a.key, a.value, true)).join('')}
                </div>
            `;
        }

        if (otherAttrs.length > 0) {
            html += `
                <div class="attr-group">
                    <div class="attr-group-title">Other Attributes</div>
                    ${otherAttrs.map(a => this.renderAttrInput(a.key, a.value, false)).join('')}
                </div>
            `;
        }

        return html;
    },

    renderAttrInput(key, value, isNumeric) {
        if (isNumeric) {
            const parsed = parseUnitValue(value);
            return `
                <div class="attr-row">
                    <label class="attr-label">${key}</label>
                    <div class="attr-value">
                        <input type="number" 
                               data-attr="${key}" 
                               value="${parsed.num}" 
                               step="0.01"
                               class="attr-input-numeric">
                        <span class="attr-unit">${parsed.unit}</span>
                    </div>
                </div>
            `;
        }

        const displayValue = String(value).replace(/"/g, '&quot;');
        return `
            <div class="attr-row">
                <label class="attr-label">${key}</label>
                <div class="attr-value">
                    <input type="text" data-attr="${key}" value="${displayValue}">
                </div>
            </div>
        `;
    },

    renderTextContent(text) {
        return `
            <div class="text-content">
                <div class="attr-group-title">Text Content</div>
                <textarea id="node-text">${text.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
            </div>
        `;
    },

    renderChildSummary(summary) {
        const items = Object.entries(summary).map(([tag, count]) => 
            `<span class="child-tag">${tag}: ${count}</span>`
        ).join(', ');

        return `
            <div class="attr-group">
                <div class="attr-group-title">Children</div>
                <div style="font-size: 13px; color: #888;">${items}</div>
            </div>
        `;
    },

    renderMergeSection(data) {
        const tagsWithMultiple = Object.entries(data.childSummary).filter(([_, count]) => count >= 2);
        if (tagsWithMultiple.length === 0) return '';

        return `
            <div class="attr-group merge-section">
                <div class="attr-group-title">Merge Children</div>
                <div class="merge-controls">
                    <select id="merge-tag-select">
                        ${tagsWithMultiple.map(([tag, count]) => 
                            `<option value="${tag}">${tag} (${count})</option>`
                        ).join('')}
                    </select>
                    <button class="btn-secondary" onclick="PropertyPanel.loadChildrenForMerge()">Select</button>
                </div>
                <div id="merge-children-list" class="merge-children-list"></div>
                <button id="btn-merge" class="btn-apply" style="display:none" onclick="PropertyPanel.mergeSelected()">Merge Selected</button>
            </div>
        `;
    },

    async loadChildrenForMerge() {
        const select = this.container.querySelector('#merge-tag-select');
        const tag = select.value;
        
        try {
            const data = await API.getNode(this.currentPath);
            if (data.error) return;

            const list = this.container.querySelector('#merge-children-list');
            const children = data.children || [];
            
            // Filter children by tag
            const filteredChildren = children.filter(child => {
                const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                return childTag === tag;
            });

            if (filteredChildren.length < 2) {
                list.innerHTML = '<p class="placeholder">Not enough children to merge</p>';
                return;
            }

            this.selectedChildren.clear();
            list.innerHTML = filteredChildren.map((child, idx) => {
                const childTag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
                const childText = this.getChildText(child);
                this.selectedChildren.add(idx);
                return `
                    <div class="merge-child-item">
                        <input type="checkbox" id="merge-child-${idx}" value="${idx}" checked
                               onchange="PropertyPanel.toggleChildSelection(${idx})">
                        <label for="merge-child-${idx}">
                            <span class="merge-child-tag">${childTag}</span>
                            <span class="merge-child-text">${childText || '(empty)'}</span>
                        </label>
                    </div>
                `;
            }).join('');

            this.container.querySelector('#btn-merge').style.display = 'block';
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    getChildText(child) {
        const tag = Object.keys(child).find(k => k !== ':@' && !k.startsWith('@_'));
        if (!tag || !Array.isArray(child[tag])) return '';
        
        let text = '';
        for (const c of child[tag]) {
            if (typeof c === 'string') {
                text += c;
            } else if (c['#text'] !== undefined) {
                text += c['#text'];
            }
        }
        return text;
    },

    toggleChildSelection(idx) {
        if (this.selectedChildren.has(idx)) {
            this.selectedChildren.delete(idx);
        } else {
            this.selectedChildren.add(idx);
        }
    },

    async mergeSelected() {
        if (this.selectedChildren.size < 2) {
            showNotification('Select at least 2 children to merge', 'error');
            return;
        }

        const select = this.container.querySelector('#merge-tag-select');
        const tag = select.value;
        const indices = Array.from(this.selectedChildren).sort((a, b) => a - b);

        try {
            const result = await API.mergeChildren(this.currentPath, indices, tag);
            if (result.error) {
                showNotification(result.error, 'error');
            } else {
                showNotification('Children merged successfully', 'success');
                // Update only the affected node in the tree
                const success = await App.updateTreeNode(this.currentPath);
                if (!success) {
                    // Fallback to full tree reload if node update fails
                    await App.loadTree();
                }
                // Refresh the property panel
                await this.show(this.currentPath);
            }
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    async applyChanges() {
        if (!this.currentPath) return;

        const updates = { attributes: {} };
        const inputs = this.container.querySelectorAll('[data-attr]');

        inputs.forEach(input => {
            const key = input.dataset.attr;
            let value = input.value;

            if (input.classList.contains('attr-input-numeric')) {
                const unitSpan = input.parentElement.querySelector('.attr-unit');
                const unit = unitSpan ? unitSpan.textContent : 'cm';
                value = `${value}${unit}`;
            }

            updates.attributes[key] = value;
        });

        const textarea = this.container.querySelector('#node-text');
        if (textarea) {
            updates.text = textarea.value;
        }

        try {
            const result = await API.updateNode(this.currentPath, updates);
            if (result.error) {
                showNotification(result.error, 'error');
            } else {
                showNotification('Changes applied', 'success');
            }
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    hide() {
        this.container.innerHTML = '<p class="placeholder">Select a node from the tree to edit its properties</p>';
        this.currentPath = null;
        this.currentData = null;
        this.selectedChildren.clear();
    }
};
