const { XMLBuilder } = require('fast-xml-parser');
const fs = require('fs');
const path = require('path');

function saveXML(filePath, parsedData) {
    const { declaration, root } = parsedData;

    const builder = new XMLBuilder({
        preserveOrder: true,
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        attributesGroupName: false,
        format: true,
        indentBy: '  ',
        suppressBooleanAttributes: false,
        parseAttributeValue: false,
        trimValues: false,
        processEntities: false,
    });

    const xmlContent = builder.build([root]);

    const fullContent = `${declaration}\n${xmlContent}`;

    const backupPath = filePath + '.bak';
    if (fs.existsSync(filePath)) {
        fs.copyFileSync(filePath, backupPath);
    }

    fs.writeFileSync(filePath, fullContent, 'utf-8');

    return {
        success: true,
        path: filePath,
        backup: backupPath,
    };
}

module.exports = { saveXML };
