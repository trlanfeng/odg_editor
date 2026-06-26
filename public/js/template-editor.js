const TemplateEditor = {
    container: null,
    panel: null,
    templates: [],
    values: {},

    init(panel, container) {
        this.panel = panel;
        this.container = container;
    },

    async show() {
        this.panel.style.display = 'block';
        this.container.innerHTML = '<p class="placeholder">Loading templates...</p>';

        try {
            const data = await API.getTemplates();
            if (data.error) {
                this.container.innerHTML = `<p class="placeholder">${data.error}</p>`;
                return;
            }

            this.templates = data.templates || [];
            this.values = {};

            for (const t of this.templates) {
                this.values[t.name] = t.value || '';
            }

            this.render();
        } catch (err) {
            this.container.innerHTML = `<p class="placeholder">Error: ${err.message}</p>`;
        }
    },

    render() {
        if (this.templates.length === 0) {
            this.container.innerHTML = '<p class="placeholder">No template variables found</p>';
            return;
        }

        const table = document.createElement('table');
        table.className = 'template-table';

        table.innerHTML = `
            <thead>
                <tr>
                    <th>Variable</th>
                    <th>Value</th>
                    <th>Count</th>
                </tr>
            </thead>
            <tbody>
                ${this.templates.map(t => this.renderRow(t)).join('')}
            </tbody>
        `;

        this.container.innerHTML = '';
        this.container.appendChild(table);
    },

    renderRow(template) {
        const isBroken = template.broken;
        const rowClass = isBroken ? 'template-broken' : '';
        const occurrences = template.occurrences ? template.occurrences.length : 0;
        const currentValue = this.values[template.name] || '';

        return `
            <tr class="${rowClass}">
                <td>
                    <span class="template-name">{{${template.name}}}</span>
                    ${isBroken ? '<span class="template-occurrences"> (broken across spans)</span>' : ''}
                </td>
                <td>
                    <input type="text" 
                           class="template-input" 
                           data-var="${template.name}"
                           value="${currentValue.replace(/"/g, '&quot;')}"
                           placeholder="Enter value...">
                </td>
                <td>
                    <span class="template-occurrences">${occurrences} place${occurrences !== 1 ? 's' : ''}</span>
                </td>
            </tr>
        `;
    },

    getVariables() {
        const variables = {};
        const inputs = this.container.querySelectorAll('.template-input');

        inputs.forEach(input => {
            const varName = input.dataset.var;
            const value = input.value.trim();
            if (value) {
                variables[varName] = value;
            }
        });

        return variables;
    },

    async apply() {
        const variables = this.getVariables();

        if (Object.keys(variables).length === 0) {
            showNotification('No values to apply', 'error');
            return;
        }

        try {
            const result = await API.updateTemplates(variables);
            if (result.error) {
                showNotification(result.error, 'error');
            } else {
                const count = result.updated ? result.updated.length : 0;
                showNotification(`Updated ${count} template${count !== 1 ? 's' : ''}`, 'success');
            }
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    hide() {
        this.panel.style.display = 'none';
    }
};
