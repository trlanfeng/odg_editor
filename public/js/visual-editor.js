const VisualEditor = {
    container: null,
    canvas: null,
    frames: [],
    pageSize: { width: 0, height: 0 },
    scale: 30,
    selectedFrames: new Set(),
    isDragging: false,
    dragStart: null,
    dragOffsets: null,
    mode: 'select',
    onSelect: null,
    onPositionChange: null,

    init(container, onSelect, onPositionChange) {
        this.container = container;
        this.onSelect = onSelect;
        this.onPositionChange = onPositionChange;

        document.getElementById('btn-visual-refresh').addEventListener('click', () => this.loadFrames());
        document.getElementById('btn-visual-fit').addEventListener('click', () => this.fitToView());
        document.getElementById('btn-mode-select').addEventListener('click', () => this.setMode('select'));
        document.getElementById('btn-mode-move').addEventListener('click', () => this.setMode('move'));
        document.getElementById('btn-duplicate').addEventListener('click', () => this.duplicateSelected());
        document.getElementById('btn-delete').addEventListener('click', () => this.deleteSelected());

        document.addEventListener('keydown', (e) => this.handleKeyDown(e));
    },

    setMode(mode) {
        this.mode = mode;
        document.getElementById('btn-mode-select').classList.toggle('active', mode === 'select');
        document.getElementById('btn-mode-move').classList.toggle('active', mode === 'move');
        document.getElementById('visual-mode-info').textContent = `Mode: ${mode === 'select' ? 'Select' : 'Move'}`;
        
        if (this.canvas) {
            this.canvas.style.cursor = mode === 'select' ? 'default' : 'grab';
        }
        this.updateCursorStyles();
    },

    updateCursorStyles() {
        if (!this.canvas) return;
        const rects = this.canvas.querySelectorAll('.frame-rect');
        rects.forEach(rect => {
            const path = rect.getAttribute('data-path');
            const isSelected = Array.from(this.selectedFrames).some(f => f.path === path);
            if (this.mode === 'select') {
                rect.style.cursor = 'pointer';
            } else {
                rect.style.cursor = isSelected ? 'grab' : 'default';
            }
        });
    },

    async loadFrames() {
        try {
            const data = await API.getVisualFrames();
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            this.frames = data.frames || [];
            this.pageSize = data.pageSize || { width: 0, height: 0 };
            
            this.render();
        } catch (err) {
            showNotification(`Error loading frames: ${err.message}`, 'error');
        }
    },

    render() {
        this.container.innerHTML = '';

        if (this.frames.length === 0) {
            this.container.innerHTML = '<div class="visual-editor-hint">No draw:frame elements found</div>';
            return;
        }

        if (this.pageSize.width <= 0 || this.pageSize.height <= 0) {
            this.container.innerHTML = '<div class="visual-editor-hint">Invalid page size</div>';
            return;
        }

        const svgNS = 'http://www.w3.org/2000/svg';
        const containerRect = this.container.getBoundingClientRect();
        const padding = 40;
        const availWidth = containerRect.width - padding;
        const availHeight = containerRect.height - padding;
        
        const scaleX = availWidth / this.pageSize.width;
        const scaleY = availHeight / this.pageSize.height;
        this.scale = Math.min(scaleX, scaleY);
        
        const widthPx = this.pageSize.width * this.scale;
        const heightPx = this.pageSize.height * this.scale;

        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'visual-editor-canvas');
        svg.setAttribute('width', widthPx);
        svg.setAttribute('height', heightPx);
        svg.setAttribute('viewBox', `0 0 ${this.pageSize.width} ${this.pageSize.height}`);
        svg.style.cursor = this.mode === 'select' ? 'default' : 'grab';

        this.drawGrid(svg, svgNS);

        this.frames.forEach((frame, idx) => {
            this.drawFrame(svg, svgNS, frame, idx);
        });

        this.canvas = svg;
        this.container.appendChild(svg);

        this.bindCanvasEvents();
    },

    drawGrid(svg, svgNS) {
        const gridGroup = document.createElementNS(svgNS, 'g');
        gridGroup.setAttribute('class', 'grid');

        for (let x = 0; x <= this.pageSize.width; x++) {
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', x);
            line.setAttribute('y1', 0);
            line.setAttribute('x2', x);
            line.setAttribute('y2', this.pageSize.height);
            line.setAttribute('class', x % 5 === 0 ? 'grid-line-major' : 'grid-line');
            gridGroup.appendChild(line);
        }

        for (let y = 0; y <= this.pageSize.height; y++) {
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', 0);
            line.setAttribute('y1', y);
            line.setAttribute('x2', this.pageSize.width);
            line.setAttribute('y2', y);
            line.setAttribute('class', y % 5 === 0 ? 'grid-line-major' : 'grid-line');
            gridGroup.appendChild(line);
        }

        svg.appendChild(gridGroup);
    },

    drawFrame(svg, svgNS, frame, idx) {
        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', frame.x);
        rect.setAttribute('y', frame.y);
        rect.setAttribute('width', frame.width);
        rect.setAttribute('height', frame.height);
        
        const isSelected = Array.from(this.selectedFrames).some(f => f.path === frame.path);
        rect.setAttribute('class', `frame-rect${isSelected ? ' selected' : ''}`);
        rect.setAttribute('data-path', frame.path);
        rect.setAttribute('data-index', idx);

        if (this.mode === 'select') {
            rect.style.cursor = 'pointer';
        } else {
            rect.style.cursor = isSelected ? 'grab' : 'default';
        }

        svg.appendChild(rect);

        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', frame.x + 0.1);
        label.setAttribute('y', frame.y + 0.3);
        label.setAttribute('class', 'frame-label');
        label.textContent = `#${idx}`;
        svg.appendChild(label);
    },

    bindCanvasEvents() {
        if (!this.canvas) return;

        this.canvas.addEventListener('mousedown', (e) => this.handleMouseDown(e));
        this.canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
        this.canvas.addEventListener('mouseup', (e) => this.handleMouseUp(e));
        this.canvas.addEventListener('mouseleave', (e) => this.handleMouseUp(e));

        this.canvas.setAttribute('tabindex', '0');
    },

    getSVGPoint(e) {
        const pt = this.canvas.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        return pt.matrixTransform(this.canvas.getScreenCTM().inverse());
    },

    handleMouseDown(e) {
        const target = e.target;

        if (this.mode === 'select') {
            if (target.classList.contains('frame-rect')) {
                const path = target.getAttribute('data-path');
                const frame = this.frames.find(f => f.path === path);
                if (frame) {
                    if (e.ctrlKey || e.metaKey) {
                        if (this.selectedFrames.has(frame)) {
                            this.selectedFrames.delete(frame);
                            target.classList.remove('selected');
                        } else {
                            this.selectedFrames.add(frame);
                            target.classList.add('selected');
                        }
                    } else {
                        this.selectedFrames.clear();
                        this.canvas.querySelectorAll('.frame-rect.selected').forEach(r => r.classList.remove('selected'));
                        this.selectedFrames.add(frame);
                        target.classList.add('selected');
                    }
                    this.updateSelectedInfo();
                    if (this.onSelect && this.selectedFrames.size === 1) {
                        this.onSelect(frame.path);
                    }
                }
            } else {
                this.selectedFrames.clear();
                this.canvas.querySelectorAll('.frame-rect.selected').forEach(r => r.classList.remove('selected'));
                this.updateSelectedInfo();
            }
        } else if (this.mode === 'move') {
            if (target.classList.contains('frame-rect')) {
                const path = target.getAttribute('data-path');
                const frame = this.frames.find(f => f.path === path);

                if (frame && this.selectedFrames.has(frame)) {
                    this.isDragging = true;
                    this.dragStart = this.getSVGPoint(e);
                    this.dragOffsets = new Map();
                    this.selectedFrames.forEach(f => {
                        this.dragOffsets.set(f.path, { x: f.x, y: f.y });
                    });
                    this.canvas.querySelectorAll('.frame-rect.selected').forEach(r => {
                        r.classList.add('dragging');
                        r.style.cursor = 'grabbing';
                    });
                    this.container.classList.add('dragging');
                }
            }
        }
    },

    handleMouseMove(e) {
        const svgPoint = this.getSVGPoint(e);
        document.getElementById('visual-cursor-pos').textContent = 
            `X: ${svgPoint.x.toFixed(2)} Y: ${svgPoint.y.toFixed(2)}`;

        if (this.isDragging && this.selectedFrames.size > 0) {
            const dx = svgPoint.x - this.dragStart.x;
            const dy = svgPoint.y - this.dragStart.y;

            this.selectedFrames.forEach(frame => {
                const offset = this.dragOffsets.get(frame.path);
                if (offset) {
                    let newX = offset.x + dx;
                    let newY = offset.y + dy;

                    newX = Math.max(0, Math.min(newX, this.pageSize.width - frame.width));
                    newY = Math.max(0, Math.min(newY, this.pageSize.height - frame.height));

                    frame.x = newX;
                    frame.y = newY;

                    this.updateFramePosition(frame);
                }
            });
        }
    },

    handleMouseUp(e) {
        if (this.isDragging && this.selectedFrames.size > 0) {
            this.isDragging = false;

            this.canvas.querySelectorAll('.frame-rect.selected').forEach(r => {
                r.classList.remove('dragging');
                r.style.cursor = 'grab';
            });
            this.container.classList.remove('dragging');

            this.selectedFrames.forEach(frame => {
                this.saveFramePosition(frame);
            });
        }
    },

    handleKeyDown(e) {
        if (!this.canvas || !this.canvas.contains(document.activeElement)) return;
        if (this.selectedFrames.size === 0) return;

        if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
            e.preventDefault();
            this.duplicateSelected();
            return;
        }

        if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            this.deleteSelected();
            return;
        }

        const step = e.altKey ? 0.01 : 0.1;
        let handled = false;

        this.selectedFrames.forEach(frame => {
            switch (e.key) {
                case 'ArrowLeft':
                    frame.x = Math.max(0, frame.x - step);
                    handled = true;
                    break;
                case 'ArrowRight':
                    frame.x = Math.min(this.pageSize.width - frame.width, frame.x + step);
                    handled = true;
                    break;
                case 'ArrowUp':
                    frame.y = Math.max(0, frame.y - step);
                    handled = true;
                    break;
                case 'ArrowDown':
                    frame.y = Math.min(this.pageSize.height - frame.height, frame.y + step);
                    handled = true;
                    break;
            }
        });

        if (handled) {
            e.preventDefault();
            this.selectedFrames.forEach(frame => {
                this.updateFramePosition(frame);
                this.saveFramePosition(frame);
            });
        }
    },

    updateFramePosition(frame) {
        const rect = this.canvas.querySelector(`.frame-rect[data-path="${frame.path}"]`);
        if (!rect) return;

        rect.setAttribute('x', frame.x);
        rect.setAttribute('y', frame.y);

        const idx = this.frames.indexOf(frame);
        const labels = this.canvas.querySelectorAll('.frame-label');
        if (labels[idx]) {
            labels[idx].setAttribute('x', frame.x + 0.1);
            labels[idx].setAttribute('y', frame.y + 0.3);
        }
    },

    updateSelectedInfo() {
        const info = document.getElementById('visual-selected-info');
        if (this.selectedFrames.size === 0) {
            info.textContent = 'No selection';
        } else if (this.selectedFrames.size === 1) {
            const frame = Array.from(this.selectedFrames)[0];
            const idx = this.frames.indexOf(frame);
            info.textContent = `Selected: #${idx}`;
        } else {
            info.textContent = `Selected: ${this.selectedFrames.size} frames`;
        }
    },

    selectFrame(frame) {
        this.selectedFrames.clear();
        if (this.canvas) {
            this.canvas.querySelectorAll('.frame-rect.selected').forEach(r => r.classList.remove('selected'));
        }

        if (frame) {
            this.selectedFrames.add(frame);
            if (this.canvas) {
                const rect = this.canvas.querySelector(`.frame-rect[data-path="${frame.path}"]`);
                if (rect) rect.classList.add('selected');
            }
            if (this.onSelect) {
                this.onSelect(frame.path);
            }
        }
        this.updateSelectedInfo();
        this.updateCursorStyles();
    },

    async duplicateSelected() {
        if (this.selectedFrames.size === 0) {
            showNotification('No frames selected', 'error');
            return;
        }

        const paths = Array.from(this.selectedFrames).map(f => f.path);

        try {
            const data = await API.duplicateNodes(paths);
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            const errors = data.results.filter(r => r.error);
            if (errors.length > 0) {
                showNotification(`Failed to duplicate: ${errors.map(e => e.error).join(', ')}`, 'error');
            }

            const successes = data.results.filter(r => r.success);
            if (successes.length > 0) {
                showNotification(`Duplicated ${successes.length} frame(s)`, 'success');
            }

            await this.loadFrames();
            await App.loadTree();

            this.selectedFrames.clear();
            const newPaths = successes.map(r => r.newPath).filter(Boolean);
            
            setTimeout(() => {
                newPaths.forEach(path => {
                    const frame = this.frames.find(f => f.path === path);
                    if (frame) {
                        this.selectedFrames.add(frame);
                    }
                });

                if (this.canvas) {
                    this.selectedFrames.forEach(frame => {
                        const rect = this.canvas.querySelector(`.frame-rect[data-path="${frame.path}"]`);
                        if (rect) rect.classList.add('selected');
                    });
                }

                this.updateSelectedInfo();
                this.setMode('move');
            }, 100);
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    async deleteSelected() {
        if (this.selectedFrames.size === 0) {
            showNotification('No frames selected', 'error');
            return;
        }

        const paths = Array.from(this.selectedFrames).map(f => f.path);

        try {
            const data = await API.deleteNodes(paths);
            if (data.error) {
                showNotification(data.error, 'error');
                return;
            }

            const errors = data.results.filter(r => r.error);
            if (errors.length > 0) {
                showNotification(`Failed to delete: ${errors.map(e => e.error).join(', ')}`, 'error');
            }

            const successes = data.results.filter(r => r.success);
            if (successes.length > 0) {
                showNotification(`Deleted ${successes.length} frame(s)`, 'success');
            }

            this.selectedFrames.clear();
            await this.loadFrames();
            await App.loadTree();
        } catch (err) {
            showNotification(`Error: ${err.message}`, 'error');
        }
    },

    async saveFramePosition(frame) {
        const xValue = `${frame.x.toFixed(3)}cm`;
        const yValue = `${frame.y.toFixed(3)}cm`;

        try {
            const result = await API.updateNode(frame.path, {
                attributes: {
                    'svg:x': xValue,
                    'svg:y': yValue
                }
            });

            if (result.error) {
                showNotification(result.error, 'error');
            } else {
                if (this.onPositionChange) {
                    this.onPositionChange(frame.path, frame.x, frame.y);
                }
            }
        } catch (err) {
            showNotification(`Error saving position: ${err.message}`, 'error');
        }
    },

    fitToView() {
        if (!this.canvas) return;

        const containerRect = this.container.getBoundingClientRect();
        const padding = 40;
        const availWidth = containerRect.width - padding;
        const availHeight = containerRect.height - padding;

        const scaleX = availWidth / this.pageSize.width;
        const scaleY = availHeight / this.pageSize.height;

        this.scale = Math.min(scaleX, scaleY);
        this.render();
    },

    highlightFrame(path) {
        this.selectFrame(this.frames.find(f => f.path === path) || null);
    },

    refresh() {
        this.loadFrames();
    }
};
