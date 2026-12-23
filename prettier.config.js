/** @type {import("prettier").Config} */
const config = {
    useTabs: false,
    tabWidth: 4,
    endOfLine: 'lf',
    singleQuote: true,
    printWidth: 120,
    bracketSpacing: true,
    overrides: [
        {
            files: '*.js',
            options: {
                semi: true,
                trailingComma: 'none'
            }
        },
        {
            files: '*.ts',
            options: {
                semi: true,
                trailingComma: 'all'
            }
        },
        {
            files: ['*.json'],
            options: {
                tabWidth: 2
            }
        },
        {
            files: '*.html',
            options: {
                bracketSameLine: true,
                htmlWhitespaceSensitivity: 'ignore'
            }
        },
        {
            files: '*.css',
            options: {
                htmlWhitespaceSensitivity: 'css'
            }
        }
    ]
};

export default config;
